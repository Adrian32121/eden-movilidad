import { randomUUID } from 'node:crypto';
import type {
  AuthenticatedUser,
  ConcessionaireSettlementRecord,
  ErpSettlementPreview,
  ErpSettlementRouteBreakdown,
  ExecuteErpSettlementCutoffRequest,
  LedgerTransactionEntry,
} from '@eden/contracts';
import { EDOMEX_ORGANIZATIONS } from '@eden/edomex-catalog';
import { sha256Hex } from './crypto-auth.ts';
import type { EdenDatabase } from './db.ts';
import { ApiProblemError } from './errors.ts';

export interface ErpSettlementEngineOptions {
  pspClearingFeeBps?: number; // Default 185 bps = 1.85%
  platformTechReserveBps?: number; // Default 65 bps = 0.65%
}

/**
 * Motor Financiero de Corte, Conciliación y Liquidación Diaria a Concesionarias (Fase 8A):
 * - Concilia pasajes QR/NFC liquidados, reembolsos, comisiones operativas PSP y retención tecnológica.
 * - Garantiza integridad exacta de partida doble al centavo entero (MinorMxn).
 * - Aplica Invariante 1: bloqueo estricto HTTP 403 ante MunicipalAuthority, Citizen y Driver,
 *   más aislamiento multiempresa estricto entre organizaciones concesionarias.
 */
export class ErpConcessionaireSettlementEngine {
  private readonly db: EdenDatabase;
  public readonly pspClearingFeeBps: number;
  public readonly platformTechReserveBps: number;

  constructor(db: EdenDatabase, opts: ErpSettlementEngineOptions = {}) {
    this.db = db;
    this.pspClearingFeeBps = opts.pspClearingFeeBps ?? 185; // 1.85%
    this.platformTechReserveBps = opts.platformTechReserveBps ?? 65; // 0.65%
  }

  /**
   * Invariante 1 + Aislamiento Multi-Organización:
   * Ni MunicipalAuthority, ni Citizen, ni Driver, ni ControlCenterOperator tienen acceso a finanzas privadas ERP.
   */
  public resolveAuthorizedOrganizationId(
    actor: AuthenticatedUser,
    requestedOrgId?: string | null,
  ): { organizationId: string; organizationName: string } {
    if (
      actor.role !== 'StateAuthority' &&
      actor.role !== 'ConcessionaireAdmin' &&
      actor.role !== 'FleetSupervisor'
    ) {
      throw new ApiProblemError({
        status: 403,
        code: 'ERP_SETTLEMENTS_FORBIDDEN_ROLE',
        title: 'Acceso financiero ERP restringido (LGPDPPSO / Invariante 1)',
        detail:
          'Las autoridades municipales y usuarios no empresariales no tienen acceso a ingresos ni liquidaciones privadas de concesionarias.',
      });
    }

    let targetOrgId: string | null = null;
    if (actor.role === 'StateAuthority') {
      targetOrgId = requestedOrgId?.trim() || 'org-xinantecatl-toluca';
    } else {
      if (!actor.organizationId) {
        throw new ApiProblemError({
          status: 403,
          code: 'ERP_NO_BOUND_ORGANIZATION',
          title: 'Cuenta sin organización asignada',
          detail: 'Su usuario no tiene una organización concesionaria asociada.',
        });
      }
      if (requestedOrgId && requestedOrgId.trim() !== actor.organizationId) {
        throw new ApiProblemError({
          status: 403,
          code: 'ERP_SETTLEMENT_CROSS_TENANT_FORBIDDEN',
          title: 'Violación de aislamiento financiero multiempresa',
          detail: 'No está autorizado para consultar ni liquidar cortes de otra concesionaria.',
        });
      }
      targetOrgId = actor.organizationId;
    }

    const catalogOrg = EDOMEX_ORGANIZATIONS.find((o) => o.id === targetOrgId);
    return {
      organizationId: targetOrgId,
      organizationName: catalogOrg?.tradeName ?? actor.organizationName ?? targetOrgId,
    };
  }

  public computeSettlementPreview(params: {
    actor: AuthenticatedUser;
    organizationId?: string | null;
    periodDate?: string | null;
  }): ErpSettlementPreview {
    const { organizationId, organizationName } = this.resolveAuthorizedOrganizationId(
      params.actor,
      params.organizationId,
    );
    const periodDate = (params.periodDate?.trim() || new Date().toISOString().slice(0, 10));

    const alreadySettledRows = this.db.sqlite
      .prepare('SELECT ledger_tx_id FROM erp_settled_tx_links')
      .all() as Array<{ ledger_tx_id: string }>;
    const alreadySettledIds = new Set(alreadySettledRows.map((r) => r.ledger_tx_id));

    const txRows = this.db.sqlite
      .prepare('SELECT payload_json FROM ledger_transactions ORDER BY created_at ASC')
      .all() as Array<{ payload_json: string }>;

    const clearingTag = `CONCESSIONAIRE_CLEARING:${organizationId}`;

    let qrTripsCount = 0;
    let nfcTripsCount = 0;
    let refundsCount = 0;
    let grossFaresMinorMxn = 0;
    let refundsMinorMxn = 0;
    const eligibleLedgerTxIds: string[] = [];
    const byRoute = new Map<string, ErpSettlementRouteBreakdown>();

    for (const row of txRows) {
      const tx = JSON.parse(row.payload_json) as LedgerTransactionEntry;
      if (alreadySettledIds.has(tx.id)) continue;

      const txDay = tx.createdAt.slice(0, 10);
      if (txDay > periodDate) continue;

      const belongsToOrg =
        tx.organizationId === organizationId ||
        tx.creditAccount === clearingTag ||
        tx.debitAccount === clearingTag;
      if (!belongsToOrg) continue;

      if (tx.txType === 'TRANSIT_FARE_QR' || tx.txType === 'TRANSIT_FARE_NFC') {
        eligibleLedgerTxIds.push(tx.id);
        grossFaresMinorMxn += tx.amountMinorMxn;
        const routeCode = tx.routeCode ?? 'SIN-RUTA';
        let rb = byRoute.get(routeCode);
        if (!rb) {
          rb = { routeCode, qrTripsCount: 0, nfcTripsCount: 0, grossMinorMxn: 0 };
          byRoute.set(routeCode, rb);
        }
        rb.grossMinorMxn += tx.amountMinorMxn;
        if (tx.txType === 'TRANSIT_FARE_QR') {
          qrTripsCount++;
          rb.qrTripsCount++;
        } else {
          nfcTripsCount++;
          rb.nfcTripsCount++;
        }
      } else if (tx.txType === 'FARE_REFUND') {
        eligibleLedgerTxIds.push(tx.id);
        refundsCount++;
        refundsMinorMxn += tx.amountMinorMxn;
      }
    }

    const netFaresBeforeFeesMinorMxn = Math.max(0, grossFaresMinorMxn - refundsMinorMxn);
    const pspClearingFeeMinorMxn = Math.round(
      (netFaresBeforeFeesMinorMxn * this.pspClearingFeeBps) / 10_000,
    );
    const platformTechReserveMinorMxn = Math.round(
      (netFaresBeforeFeesMinorMxn * this.platformTechReserveBps) / 10_000,
    );
    const netPayableMinorMxn = Math.max(
      0,
      netFaresBeforeFeesMinorMxn - pspClearingFeeMinorMxn - platformTechReserveMinorMxn,
    );

    const doubleEntryBalanced =
      grossFaresMinorMxn - refundsMinorMxn === netFaresBeforeFeesMinorMxn &&
      pspClearingFeeMinorMxn + platformTechReserveMinorMxn + netPayableMinorMxn ===
        netFaresBeforeFeesMinorMxn;

    return {
      organizationId,
      organizationName,
      periodDate,
      eligibleTransactionsCount: eligibleLedgerTxIds.length,
      qrTripsCount,
      nfcTripsCount,
      refundsCount,
      grossFaresMinorMxn,
      refundsMinorMxn,
      netFaresBeforeFeesMinorMxn,
      pspClearingFeeBps: this.pspClearingFeeBps,
      pspClearingFeeMinorMxn,
      platformTechReserveBps: this.platformTechReserveBps,
      platformTechReserveMinorMxn,
      netPayableMinorMxn,
      currency: 'MXN',
      doubleEntryBalanced,
      eligibleLedgerTxIds,
      routeBreakdown: Array.from(byRoute.values()).sort(
        (a, b) => b.grossMinorMxn - a.grossMinorMxn,
      ),
    };
  }

  public executeDailyCutoff(
    actor: AuthenticatedUser,
    input: ExecuteErpSettlementCutoffRequest,
  ): {
    duplicateAcked: boolean;
    settlement: ConcessionaireSettlementRecord;
  } {
    if (actor.role !== 'StateAuthority' && actor.role !== 'ConcessionaireAdmin') {
      throw new ApiProblemError({
        status: 403,
        code: 'ERP_SETTLEMENT_EXECUTION_FORBIDDEN',
        title: 'Permisos insuficientes para ejecutar corte financiero',
        detail: 'Solo la administración titular de la concesionaria o autoridad estatal puede cerrar cortes de liquidación.',
      });
    }

    const { organizationId } = this.resolveAuthorizedOrganizationId(
      actor,
      input.organizationId ?? null,
    );

    // 1. Idempotencia estricta por idempotencyKey
    const existingRow = this.db.sqlite
      .prepare('SELECT payload_json FROM concessionaire_settlements WHERE idempotency_key = ?')
      .get(input.idempotencyKey.trim()) as { payload_json: string } | undefined;

    if (existingRow) {
      const existing = JSON.parse(existingRow.payload_json) as ConcessionaireSettlementRecord;
      if (actor.role !== 'StateAuthority' && existing.organizationId !== organizationId) {
        throw new ApiProblemError({
          status: 403,
          code: 'ERP_SETTLEMENT_CROSS_TENANT_FORBIDDEN',
          title: 'Aislamiento financiero multiempresa',
          detail: 'La llave de idempotencia pertenece a otra organización.',
        });
      }
      return { duplicateAcked: true, settlement: existing };
    }

    const preview = this.computeSettlementPreview({
      actor,
      organizationId,
      periodDate: input.periodDate ?? null,
    });

    if (preview.eligibleTransactionsCount === 0 || preview.netPayableMinorMxn <= 0) {
      throw new ApiProblemError({
        status: 409,
        code: 'ERP_NO_PENDING_FARES_TO_SETTLE',
        title: 'Sin pasajes pendientes de liquidar en el periodo',
        detail: `No existen pasajes QR/NFC pendientes de corte para ${preview.organizationName} al ${preview.periodDate}.`,
      });
    }

    if (!preview.doubleEntryBalanced) {
      throw new ApiProblemError({
        status: 500,
        code: 'ERP_DOUBLE_ENTRY_IMBALANCE',
        title: 'Bloqueo preventivo por descuadre de partida doble',
        detail: 'La suma de comisiones, retenciones y neto pagadero no cuadra con los ingresos netos.',
      });
    }

    const now = new Date().toISOString();
    const folio = `SETL-${preview.periodDate.replace(/-/g, '')}-${randomUUID().slice(0, 6).toUpperCase()}`;
    const speiTrackingKey = `EDEN${preview.periodDate.replace(/-/g, '')}${randomUUID().replace(/-/g, '').slice(0, 14).toUpperCase()}`;

    const payoutTx: LedgerTransactionEntry = {
      id: `tx-setl-${randomUUID().slice(0, 10)}`,
      idempotencyKey: `settlement-payout-${input.idempotencyKey.trim()}`,
      txType: 'CONCESSIONAIRE_SETTLEMENT_PAYOUT',
      debitAccount: `CONCESSIONAIRE_CLEARING:${preview.organizationId}`,
      creditAccount: `CONCESSIONAIRE_BANK_SPEI:${preview.organizationId}:${input.destinationClabeMasked}`,
      amountMinorMxn: preview.netPayableMinorMxn,
      currency: 'MXN',
      organizationId: preview.organizationId,
      routeCode: null,
      vehicleEconomic: null,
      pspReference: speiTrackingKey,
      status: 'SETTLED',
      createdAt: now,
    };

    const canonicalForHash = [
      folio,
      preview.organizationId,
      preview.periodDate,
      preview.grossFaresMinorMxn,
      preview.refundsMinorMxn,
      preview.pspClearingFeeMinorMxn,
      preview.platformTechReserveMinorMxn,
      preview.netPayableMinorMxn,
      payoutTx.id,
      speiTrackingKey,
      preview.eligibleLedgerTxIds.join(','),
    ].join('|');

    const settlement: ConcessionaireSettlementRecord = {
      ...preview,
      id: `setl-${randomUUID().slice(0, 12)}`,
      folio,
      idempotencyKey: input.idempotencyKey.trim(),
      payoutLedgerTxId: payoutTx.id,
      destinationClabeMasked: input.destinationClabeMasked,
      speiTrackingKey,
      status: 'SETTLED_DISPERSED',
      executedByUserId: actor.id,
      executedByRole: actor.role,
      notes: input.notes?.trim() || null,
      settlementHashSha256: sha256Hex(canonicalForHash),
      createdAt: now,
    };

    this.db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      this.db.sqlite
        .prepare(
          `INSERT INTO ledger_transactions
           (id, idempotency_key, organization_id, amount_minor_mxn, created_at, payload_json)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          payoutTx.id,
          payoutTx.idempotencyKey,
          payoutTx.organizationId,
          payoutTx.amountMinorMxn,
          payoutTx.createdAt,
          JSON.stringify(payoutTx),
        );

      const linkStmt = this.db.sqlite.prepare(
        `INSERT INTO erp_settled_tx_links (ledger_tx_id, settlement_id, settled_at)
         VALUES (?, ?, ?)`,
      );
      for (const txId of preview.eligibleLedgerTxIds) {
        linkStmt.run(txId, settlement.id, now);
      }

      this.db.sqlite
        .prepare(
          `INSERT INTO concessionaire_settlements
           (id, folio, idempotency_key, organization_id, period_date, net_payable_minor_mxn, created_at, payload_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          settlement.id,
          settlement.folio,
          settlement.idempotencyKey,
          settlement.organizationId,
          settlement.periodDate,
          settlement.netPayableMinorMxn,
          settlement.createdAt,
          JSON.stringify(settlement),
        );

      this.db.sqlite.exec('COMMIT');
    } catch (err) {
      this.db.sqlite.exec('ROLLBACK');
      throw err;
    }

    this.db.appendAuditEvent({
      actorUserId: actor.id,
      actorRole: actor.role,
      organizationId: settlement.organizationId,
      actionCode: 'ERP_SETTLEMENT_CUTOFF_EXECUTED',
      targetEntityType: 'CONCESSIONAIRE_SETTLEMENT',
      targetEntityId: settlement.id,
      summary: {
        folio: settlement.folio,
        periodDate: settlement.periodDate,
        grossFaresMinorMxn: settlement.grossFaresMinorMxn,
        netPayableMinorMxn: settlement.netPayableMinorMxn,
        speiTrackingKey: settlement.speiTrackingKey,
      },
    });

    return { duplicateAcked: false, settlement };
  }

  public listSettlements(
    actor: AuthenticatedUser,
    requestedOrgId?: string | null,
  ): ConcessionaireSettlementRecord[] {
    if (actor.role === 'StateAuthority' && !requestedOrgId) {
      const rows = this.db.sqlite
        .prepare('SELECT payload_json FROM concessionaire_settlements ORDER BY created_at DESC LIMIT 60')
        .all() as Array<{ payload_json: string }>;
      return rows.map((r) => JSON.parse(r.payload_json) as ConcessionaireSettlementRecord);
    }

    const { organizationId } = this.resolveAuthorizedOrganizationId(actor, requestedOrgId);
    const rows = this.db.sqlite
      .prepare(
        'SELECT payload_json FROM concessionaire_settlements WHERE organization_id = ? ORDER BY created_at DESC LIMIT 60',
      )
      .all(organizationId) as Array<{ payload_json: string }>;

    return rows.map((r) => JSON.parse(r.payload_json) as ConcessionaireSettlementRecord);
  }

  public getSettlementById(
    actor: AuthenticatedUser,
    settlementId: string,
  ): ConcessionaireSettlementRecord {
    // Valida primero permiso de rol ERP (403 inmediato para MunicipalAuthority)
    if (
      actor.role !== 'StateAuthority' &&
      actor.role !== 'ConcessionaireAdmin' &&
      actor.role !== 'FleetSupervisor'
    ) {
      throw new ApiProblemError({
        status: 403,
        code: 'ERP_SETTLEMENTS_FORBIDDEN_ROLE',
        title: 'Acceso financiero ERP restringido',
        detail: 'No tiene permisos para consultar liquidaciones empresariales.',
      });
    }

    const row = this.db.sqlite
      .prepare('SELECT payload_json FROM concessionaire_settlements WHERE id = ? OR folio = ?')
      .get(settlementId, settlementId) as { payload_json: string } | undefined;

    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'ERP_SETTLEMENT_NOT_FOUND',
        title: 'Corte de liquidación no encontrado',
        detail: `No existe ningún acta de liquidación con identificador ${settlementId}.`,
      });
    }

    const rec = JSON.parse(row.payload_json) as ConcessionaireSettlementRecord;
    if (actor.role !== 'StateAuthority' && rec.organizationId !== actor.organizationId) {
      throw new ApiProblemError({
        status: 403,
        code: 'ERP_SETTLEMENT_CROSS_TENANT_FORBIDDEN',
        title: 'Aislamiento financiero multiempresa',
        detail: 'El acta solicitada pertenece a otra concesionaria.',
      });
    }
    return rec;
  }
}
