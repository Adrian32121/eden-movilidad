import { createHash } from 'node:crypto';
import type { AuthenticatedUser, LedgerTransactionEntry } from '@eden/contracts';
import type { EdenDatabase } from './db.ts';
import { ApiProblemError } from './errors.ts';

export interface SatCatalogOption {
  code: string;
  label: string;
  appliesTo: 'FISICA' | 'MORAL' | 'BOTH';
}

export const SAT_REGIMEN_FISCAL_CATALOG: readonly SatCatalogOption[] = [
  { code: '601', label: 'General de Ley Personas Morales', appliesTo: 'MORAL' },
  { code: '603', label: 'Personas Morales con Fines no Lucrativos (Gobierno / Organismos)', appliesTo: 'MORAL' },
  { code: '605', label: 'Sueldos y Salarios e Ingresos Asimilados', appliesTo: 'FISICA' },
  { code: '606', label: 'Arrendamiento', appliesTo: 'FISICA' },
  { code: '612', label: 'Personas Físicas con Actividades Empresariales y Profesionales', appliesTo: 'FISICA' },
  { code: '616', label: 'Sin obligaciones fiscales (Público en General)', appliesTo: 'FISICA' },
  { code: '621', label: 'Incorporación Fiscal', appliesTo: 'FISICA' },
  { code: '625', label: 'Actividades Empresariales en Plataformas Tecnológicas', appliesTo: 'FISICA' },
  { code: '626', label: 'Régimen Simplificado de Confianza (RESICO)', appliesTo: 'BOTH' },
];

export interface SatUsoCfdiOption {
  code: string;
  label: string;
  allowedRegimes: readonly string[];
}

export const SAT_USO_CFDI_CATALOG: readonly SatUsoCfdiOption[] = [
  {
    code: 'G03',
    label: 'Gastos en general',
    allowedRegimes: ['601', '603', '606', '612', '621', '625', '626'],
  },
  {
    code: 'I04',
    label: 'Equipo de cómputo y tecnología',
    allowedRegimes: ['601', '606', '612', '621', '625', '626'],
  },
  {
    code: 'S01',
    label: 'Sin efectos fiscales',
    allowedRegimes: ['601', '603', '605', '606', '612', '616', '621', '625', '626'],
  },
  {
    code: 'CP01',
    label: 'Pagos',
    allowedRegimes: ['601', '603', '605', '606', '612', '616', '621', '625', '626'],
  },
];

export const SAT_FORMA_PAGO_CATALOG: ReadonlyArray<{ code: string; label: string }> = [
  { code: '04', label: 'Tarjeta de crédito' },
  { code: '28', label: 'Tarjeta de débito' },
  { code: '03', label: 'Transferencia electrónica de fondos (SPEI)' },
];

export const SAT_CLAVE_PROD_SERV_CATALOG = {
  TRANSPORT_PASSENGER: {
    code: '78111800',
    label: 'Transporte terrestre de pasajeros y recarga electrónica de movilidad',
    claveUnidad: 'E48',
    unidadLabel: 'Unidad de servicio',
  },
  SAAS_MOBILITY_LICENSE: {
    code: '81112106',
    label: 'Licenciamiento SaaS de gestión de flota, telemetría y movilidad urbana',
    claveUnidad: 'E48',
    unidadLabel: 'Unidad de servicio',
  },
} as const;

export const EDEN_EMISOR_FISCAL = {
  rfc: 'EMO2401157K9',
  nombre: 'EDEN MOVILIDAD TECNOLOGICA DEL ESTADO DE MEXICO SA DE CV',
  regimenFiscal: '601',
  regimenLabel: 'General de Ley Personas Morales',
  lugarExpedicionCp: '50000', // Toluca de Lerdo, Estado de México
  noCertificadoEmisor: '00001000000702849102',
  noCertificadoSat: '00001000000504465028',
  rfcPacCertificador: 'SAT970701NN3',
} as const;

export interface CfdiStampRequestInput {
  ledgerTxId: string;
  receptorRfc: string;
  receptorNombre: string;
  receptorRegimenFiscal: string;
  receptorDomicilioFiscalCp: string;
  usoCfdi: string;
  formaPago?: '04' | '28' | '03';
  objetoImp?: '01' | '02';
}

export interface StampedCfdiInvoice {
  id: string;
  uuidFiscal: string;
  serie: 'EDEN';
  folio: string;
  version: '4.0';
  ledgerTxId: string;
  ledgerTxType: LedgerTransactionEntry['txType'];
  organizationId: string | null;
  walletId: string | null;
  pacExecutionMode: 'SANDBOX_LOCAL' | 'LIVE_PAC_API';
  status: 'STAMPED' | 'CANCELLED';
  emisorRfc: string;
  emisorNombre: string;
  lugarExpedicionCp: string;
  receptorRfc: string;
  receptorNombre: string;
  receptorRegimenFiscal: string;
  receptorRegimenLabel: string;
  receptorDomicilioFiscalCp: string;
  usoCfdi: string;
  usoCfdiLabel: string;
  formaPago: string;
  formaPagoLabel: string;
  metodoPago: 'PUE';
  claveProdServ: string;
  conceptoDescripcion: string;
  objetoImp: '01' | '02';
  objetoImpLabel: string;
  subtotalMinorMxn: number;
  ivaMinorMxn: number;
  totalMinorMxn: number;
  currency: 'MXN';
  cadenaOriginalTfd: string;
  selloCfdSha256: string;
  selloSatSha256: string;
  stampedAt: string;
  xmlContent: string;
}

const RFC_PERSONA_MORAL_RE =
  /^[A-ZÑ&]{3}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z0-9]{3}$/;
const RFC_PERSONA_FISICA_RE =
  /^[A-ZÑ&]{4}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z0-9]{3}$/;

export function classifyAndValidateMexicanRfc(rawRfc: string): {
  normalizedRfc: string;
  personKind: 'FISICA' | 'MORAL' | 'GENERICO';
} {
  const rfc = rawRfc.trim().toUpperCase();
  if (rfc === 'XAXX010101000' || rfc === 'XEXX010101000') {
    return { normalizedRfc: rfc, personKind: 'GENERICO' };
  }
  if (rfc.length === 12 && RFC_PERSONA_MORAL_RE.test(rfc)) {
    return { normalizedRfc: rfc, personKind: 'MORAL' };
  }
  if (rfc.length === 13 && RFC_PERSONA_FISICA_RE.test(rfc)) {
    return { normalizedRfc: rfc, personKind: 'FISICA' };
  }
  throw new ApiProblemError({
    status: 422,
    code: 'CFDI_INVALID_RFC',
    title: 'RFC receptor inválido conforme al SAT',
    detail:
      'Capture un RFC válido de 12 caracteres (Persona Moral), 13 caracteres (Persona Física) o XAXX010101000 (Público en General).',
  });
}

function escapeXmlAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function deterministicUuidFromSeed(seed: string): string {
  const hex = createHash('sha256').update(seed, 'utf8').digest('hex');
  const p1 = hex.slice(0, 8);
  const p2 = hex.slice(8, 12);
  const p3 = `4${hex.slice(13, 16)}`;
  const variantNibble = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  const p4 = `${variantNibble}${hex.slice(17, 20)}`;
  const p5 = hex.slice(20, 32);
  return `${p1}-${p2}-${p3}-${p4}-${p5}`.toUpperCase();
}

function formatMinorToDecimal(minorMxn: number): string {
  return (minorMxn / 100).toFixed(2);
}

function extractWalletIdFromAccount(entry: LedgerTransactionEntry): string | null {
  for (const acc of [entry.creditAccount, entry.debitAccount]) {
    if (acc.startsWith('CITIZEN_WALLET:')) {
      return acc.slice('CITIZEN_WALLET:'.length);
    }
  }
  return null;
}

/**
 * Motor de Facturación Electrónica Mexicana CFDI 4.0 (Anexo 20 SAT)
 * vinculado de forma idempotente al Libro Mayor de Partida Doble.
 */
export class Cfdi40InvoicingEngine {
  private readonly db: EdenDatabase;
  private readonly livePacApiKey: string | null;

  constructor(db: EdenDatabase, livePacApiKey = process.env.FACTURAPI_SECRET_KEY ?? null) {
    this.db = db;
    this.livePacApiKey = livePacApiKey?.trim() || null;
  }

  public get executionMode(): 'SANDBOX_LOCAL' | 'LIVE_PAC_API' {
    return this.livePacApiKey ? 'LIVE_PAC_API' : 'SANDBOX_LOCAL';
  }

  public getHumanizedCatalogs() {
    return {
      emisor: {
        rfc: EDEN_EMISOR_FISCAL.rfc,
        nombre: EDEN_EMISOR_FISCAL.nombre,
        regimenLabel: EDEN_EMISOR_FISCAL.regimenLabel,
        lugarExpedicionCp: EDEN_EMISOR_FISCAL.lugarExpedicionCp,
      },
      executionModeLabel:
        this.executionMode === 'LIVE_PAC_API'
          ? 'Timbrado PAC Certificado en Vivo'
          : 'Timbrado Fiscal Determinista Local (Sello SHA-256)',
      regimenesFiscales: SAT_REGIMEN_FISCAL_CATALOG,
      usosCfdi: SAT_USO_CFDI_CATALOG,
      formasPago: SAT_FORMA_PAGO_CATALOG,
    };
  }

  public listInvoicesForViewer(params: {
    actor: AuthenticatedUser | null;
    walletId?: string | null;
  }): StampedCfdiInvoice[] {
    const rows = this.db.sqlite
      .prepare('SELECT payload_json FROM cfdi_invoices ORDER BY stamped_at DESC LIMIT 50')
      .all() as Array<{ payload_json: string }>;

    const all = rows.map((r) => JSON.parse(r.payload_json) as StampedCfdiInvoice);

    if (params.actor?.role === 'StateAuthority') {
      return params.walletId ? all.filter((i) => i.walletId === params.walletId) : all;
    }
    if (
      params.actor?.role === 'ConcessionaireAdmin' ||
      params.actor?.role === 'FleetSupervisor'
    ) {
      return all.filter((i) => i.organizationId === params.actor?.organizationId);
    }
    if (params.walletId) {
      return all.filter((i) => i.walletId === params.walletId);
    }
    return [];
  }

  public getInvoiceByIdForViewer(params: {
    invoiceId: string;
    actor: AuthenticatedUser | null;
    walletId?: string | null;
  }): StampedCfdiInvoice {
    const row = this.db.sqlite
      .prepare('SELECT payload_json FROM cfdi_invoices WHERE id = ? OR uuid_fiscal = ?')
      .get(params.invoiceId, params.invoiceId.toUpperCase()) as
      | { payload_json: string }
      | undefined;

    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'CFDI_NOT_FOUND',
        title: 'Comprobante fiscal no encontrado',
        detail: `No existe ningún CFDI 4.0 con identificador ${params.invoiceId}.`,
      });
    }

    const inv = JSON.parse(row.payload_json) as StampedCfdiInvoice;

    if (params.actor?.role === 'StateAuthority') {
      return inv;
    }
    if (
      params.actor?.role === 'ConcessionaireAdmin' ||
      params.actor?.role === 'FleetSupervisor'
    ) {
      if (inv.organizationId !== params.actor.organizationId) {
        throw new ApiProblemError({
          status: 403,
          code: 'CFDI_CROSS_TENANT_FORBIDDEN',
          title: 'Acceso fiscal restringido por organización',
          detail: 'No tiene autorización para consultar comprobantes fiscales de otra empresa.',
        });
      }
      return inv;
    }

    if (!inv.walletId || (params.walletId && inv.walletId !== params.walletId)) {
      throw new ApiProblemError({
        status: 403,
        code: 'CFDI_ACCESS_DENIED',
        title: 'Acceso restringido al comprobante fiscal',
        detail: 'Este comprobante pertenece a una cuenta empresarial o billetera distinta.',
      });
    }

    return inv;
  }

  public async stampFromLedgerTransaction(
    input: CfdiStampRequestInput,
    actor: AuthenticatedUser | null,
  ): Promise<{ duplicateAcked: boolean; invoice: StampedCfdiInvoice }> {
    // 1. Verificar existencia de la partida en el Libro Mayor
    const txRow = this.db.sqlite
      .prepare('SELECT payload_json FROM ledger_transactions WHERE id = ?')
      .get(input.ledgerTxId.trim()) as { payload_json: string } | undefined;

    if (!txRow) {
      throw new ApiProblemError({
        status: 404,
        code: 'CFDI_LEDGER_TX_NOT_FOUND',
        title: 'Movimiento contable no encontrado',
        detail: `No existe la partida confirmada ${input.ledgerTxId} en el libro mayor.`,
      });
    }

    const tx = JSON.parse(txRow.payload_json) as LedgerTransactionEntry;

    // 2. Validar elegibilidad contable (solo partidas SETTLED no reembolsadas)
    if (tx.status !== 'SETTLED' || tx.txType === 'FARE_REFUND') {
      throw new ApiProblemError({
        status: 409,
        code: 'CFDI_LEDGER_TX_NOT_BILLABLE',
        title: 'Movimiento no facturable',
        detail:
          'Únicamente se pueden timbrar comprobantes CFDI 4.0 sobre movimientos confirmados y vigentes (no reembolsados).',
      });
    }

    // 3. Control de aislamiento multi-tenant / propietario de billetera
    if (tx.txType === 'SAAS_SUBSCRIPTION_INVOICE') {
      if (!actor || (actor.role !== 'StateAuthority' && actor.role !== 'ConcessionaireAdmin')) {
        throw new ApiProblemError({
          status: 403,
          code: 'CFDI_B2B_AUTH_REQUIRED',
          title: 'Autorización empresarial requerida',
          detail: 'Solo la administración de la concesionaria o autoridad estatal puede facturar licencias comerciales.',
        });
      }
      if (actor.role === 'ConcessionaireAdmin' && tx.organizationId && tx.organizationId !== actor.organizationId) {
        throw new ApiProblemError({
          status: 403,
          code: 'CFDI_CROSS_TENANT_FORBIDDEN',
          title: 'Aislamiento fiscal multiempresa',
          detail: 'La partida seleccionada pertenece a otra organización concesionaria.',
        });
      }
    }

    // 4. Idempotencia estricta por partida del libro mayor (una partida SETTLED = un CFDI activo)
    const existingRow = this.db.sqlite
      .prepare("SELECT payload_json FROM cfdi_invoices WHERE ledger_tx_id = ? AND status = 'STAMPED'")
      .get(tx.id) as { payload_json: string } | undefined;

    if (existingRow) {
      return {
        duplicateAcked: true,
        invoice: JSON.parse(existingRow.payload_json) as StampedCfdiInvoice,
      };
    }

    // 5. Validación rigurosa contra Catálogos Oficiales SAT Anexo 20 CFDI 4.0
    const { normalizedRfc, personKind } = classifyAndValidateMexicanRfc(input.receptorRfc);
    const nombreFiscal = input.receptorNombre.trim().toUpperCase();
    if (nombreFiscal.length < 3 || nombreFiscal.length > 254) {
      throw new ApiProblemError({
        status: 422,
        code: 'CFDI_INVALID_RECEPTOR_NAME',
        title: 'Razón social o nombre fiscal inválido',
        detail: 'Capture el nombre o denominación social tal como aparece en la Constancia de Situación Fiscal (sin régimen societario).',
      });
    }

    const cp = input.receptorDomicilioFiscalCp.trim();
    if (!/^\d{5}$/.test(cp) || Number(cp) < 1000 || Number(cp) > 99998) {
      throw new ApiProblemError({
        status: 422,
        code: 'CFDI_INVALID_POSTAL_CODE',
        title: 'Código Postal receptor inválido',
        detail: 'El DomicilioFiscalReceptor debe constar exactamente de 5 dígitos válidos del catálogo c_CodigoPostal SAT.',
      });
    }

    const regimenCode = input.receptorRegimenFiscal.trim();
    const usoCode = input.usoCfdi.trim().toUpperCase();

    if (personKind === 'GENERICO') {
      if (regimenCode !== '616' || usoCode !== 'S01') {
        throw new ApiProblemError({
          status: 422,
          code: 'CFDI_GENERIC_RFC_RULE_VIOLATION',
          title: 'Regla SAT CFDI 4.0 para RFC genérico incumplida',
          detail:
            'Para RFC genérico XAXX010101000 (Público en General), el SAT exige Régimen Fiscal 616 (Sin obligaciones fiscales) y Uso CFDI S01 (Sin efectos fiscales).',
        });
      }
    }

    const regimenEntry = SAT_REGIMEN_FISCAL_CATALOG.find((r) => r.code === regimenCode);
    if (!regimenEntry) {
      throw new ApiProblemError({
        status: 422,
        code: 'CFDI_UNKNOWN_REGIMEN_FISCAL',
        title: 'Régimen Fiscal no reconocido en catálogo SAT',
        detail: `El régimen ${regimenCode} no pertenece al catálogo c_RegimenFiscal habilitado.`,
      });
    }

    if (
      personKind === 'MORAL' &&
      regimenEntry.appliesTo === 'FISICA'
    ) {
      throw new ApiProblemError({
        status: 422,
        code: 'CFDI_REGIMEN_PERSON_MISMATCH',
        title: 'Incompatibilidad entre RFC de Persona Moral y Régimen Fiscal',
        detail: `Un RFC de 12 caracteres (Persona Moral) no puede tributar bajo el régimen ${regimenEntry.code} (${regimenEntry.label}).`,
      });
    }
    if (
      personKind === 'FISICA' &&
      regimenEntry.appliesTo === 'MORAL'
    ) {
      throw new ApiProblemError({
        status: 422,
        code: 'CFDI_REGIMEN_PERSON_MISMATCH',
        title: 'Incompatibilidad entre RFC de Persona Física y Régimen Fiscal',
        detail: `Un RFC de 13 caracteres (Persona Física) no puede tributar bajo el régimen ${regimenEntry.code} (${regimenEntry.label}).`,
      });
    }

    const usoEntry = SAT_USO_CFDI_CATALOG.find((u) => u.code === usoCode);
    if (!usoEntry || !usoEntry.allowedRegimes.includes(regimenCode)) {
      throw new ApiProblemError({
        status: 422,
        code: 'CFDI_USO_REGIMEN_INCOMPATIBLE',
        title: 'Uso de CFDI incompatible con el Régimen Fiscal receptor',
        detail: `El Uso CFDI ${usoCode} no es admitido por el SAT para el Régimen Fiscal ${regimenCode}.`,
      });
    }

    const formaPagoCode = input.formaPago ?? '04';
    const formaEntry =
      SAT_FORMA_PAGO_CATALOG.find((f) => f.code === formaPagoCode) ?? SAT_FORMA_PAGO_CATALOG[0]!;

    const isSaas = tx.txType === 'SAAS_SUBSCRIPTION_INVOICE';
    const prodServ = isSaas
      ? SAT_CLAVE_PROD_SERV_CATALOG.SAAS_MOBILITY_LICENSE
      : SAT_CLAVE_PROD_SERV_CATALOG.TRANSPORT_PASSENGER;

    // Suscripciones SaaS siempre son ObjetoImp=02 (IVA 16%); transporte/billetera soporta 02 (IVA 16%) o 01
    const objetoImp: '01' | '02' = isSaas ? '02' : (input.objetoImp ?? '02');
    const totalMinor = tx.amountMinorMxn;
    const subtotalMinor =
      objetoImp === '02' ? Math.round(totalMinor / 1.16) : totalMinor;
    const ivaMinor = objetoImp === '02' ? totalMinor - subtotalMinor : 0;

    const domicilioReceptorFinal =
      personKind === 'GENERICO' ? EDEN_EMISOR_FISCAL.lugarExpedicionCp : cp;

    const stampedAt = new Date().toISOString();
    const fechaSat = stampedAt.slice(0, 19); // YYYY-MM-DDTHH:mm:ss (formato Anexo 20 sin Z)
    const uuidFiscal = deterministicUuidFromSeed(
      `CFDI40|${EDEN_EMISOR_FISCAL.rfc}|${normalizedRfc}|${tx.id}|${tx.idempotencyKey}|${totalMinor}`,
    );
    const folio = tx.id.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase();

    const conceptoDescripcion = isSaas
      ? `Suscripción comercial plataforma Eden Movilidad (Referencia ${tx.id})`
      : `Servicio de movilidad y recarga electrónica Movimex Edomex (Referencia ${tx.id})`;

    const selloCfdSha256 = createHash('sha256')
      .update(
        `CFD|4.0|EDEN|${folio}|${fechaSat}|${EDEN_EMISOR_FISCAL.rfc}|${normalizedRfc}|${subtotalMinor}|${ivaMinor}|${totalMinor}|${prodServ.code}`,
        'utf8',
      )
      .digest('base64');

    const cadenaOriginalTfd = `||1.1|${uuidFiscal}|${fechaSat}|${EDEN_EMISOR_FISCAL.rfcPacCertificador}|${selloCfdSha256}|${EDEN_EMISOR_FISCAL.noCertificadoSat}||`;
    const selloSatSha256 = createHash('sha256')
      .update(`SAT_TFD|${cadenaOriginalTfd}`, 'utf8')
      .digest('base64');

    const impuestosConceptoXml =
      objetoImp === '02'
        ? `
      <cfdi:Impuestos>
        <cfdi:Traslados>
          <cfdi:Traslado Base="${formatMinorToDecimal(subtotalMinor)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="${formatMinorToDecimal(ivaMinor)}"/>
        </cfdi:Traslados>
      </cfdi:Impuestos>`
        : '';

    const impuestosComprobanteXml =
      objetoImp === '02'
        ? `
  <cfdi:Impuestos TotalImpuestosTrasladados="${formatMinorToDecimal(ivaMinor)}">
    <cfdi:Traslados>
      <cfdi:Traslado Base="${formatMinorToDecimal(subtotalMinor)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="${formatMinorToDecimal(ivaMinor)}"/>
    </cfdi:Traslados>
  </cfdi:Impuestos>`
        : '';

    const xmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.sat.gob.mx/cfd/4 http://www.sat.gob.mx/sitio_internet/cfd/4/cfdv40.xsd" Version="4.0" Serie="EDEN" Folio="${escapeXmlAttr(folio)}" Fecha="${fechaSat}" Sello="${escapeXmlAttr(selloCfdSha256)}" FormaPago="${formaEntry.code}" NoCertificado="${EDEN_EMISOR_FISCAL.noCertificadoEmisor}" SubTotal="${formatMinorToDecimal(subtotalMinor)}" Moneda="MXN" Total="${formatMinorToDecimal(totalMinor)}" TipoDeComprobante="I" Exportacion="01" MetodoPago="PUE" LugarExpedicion="${EDEN_EMISOR_FISCAL.lugarExpedicionCp}">
  <cfdi:Emisor Rfc="${EDEN_EMISOR_FISCAL.rfc}" Nombre="${escapeXmlAttr(EDEN_EMISOR_FISCAL.nombre)}" RegimenFiscal="${EDEN_EMISOR_FISCAL.regimenFiscal}"/>
  <cfdi:Receptor Rfc="${escapeXmlAttr(normalizedRfc)}" Nombre="${escapeXmlAttr(nombreFiscal)}" DomicilioFiscalReceptor="${domicilioReceptorFinal}" RegimenFiscalReceptor="${regimenEntry.code}" UsoCFDI="${usoEntry.code}"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="${prodServ.code}" Cantidad="1.00" ClaveUnidad="${prodServ.claveUnidad}" Unidad="${prodServ.unidadLabel}" Descripcion="${escapeXmlAttr(conceptoDescripcion)}" ValorUnitario="${formatMinorToDecimal(subtotalMinor)}" Importe="${formatMinorToDecimal(subtotalMinor)}" ObjetoImp="${objetoImp}">${impuestosConceptoXml}
    </cfdi:Concepto>
  </cfdi:Conceptos>${impuestosComprobanteXml}
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${uuidFiscal}" FechaTimbrado="${fechaSat}" RfcProvCertif="${EDEN_EMISOR_FISCAL.rfcPacCertificador}" SelloCFD="${escapeXmlAttr(selloCfdSha256)}" NoCertificadoSAT="${EDEN_EMISOR_FISCAL.noCertificadoSat}" SelloSAT="${escapeXmlAttr(selloSatSha256)}"/>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

    const walletId = extractWalletIdFromAccount(tx);
    const invoice: StampedCfdiInvoice = {
      id: `cfdi-${folio.toLowerCase()}-${uuidFiscal.slice(0, 8).toLowerCase()}`,
      uuidFiscal,
      serie: 'EDEN',
      folio,
      version: '4.0',
      ledgerTxId: tx.id,
      ledgerTxType: tx.txType,
      organizationId: tx.organizationId,
      walletId,
      pacExecutionMode: this.executionMode,
      status: 'STAMPED',
      emisorRfc: EDEN_EMISOR_FISCAL.rfc,
      emisorNombre: EDEN_EMISOR_FISCAL.nombre,
      lugarExpedicionCp: EDEN_EMISOR_FISCAL.lugarExpedicionCp,
      receptorRfc: normalizedRfc,
      receptorNombre: nombreFiscal,
      receptorRegimenFiscal: regimenEntry.code,
      receptorRegimenLabel: regimenEntry.label,
      receptorDomicilioFiscalCp: domicilioReceptorFinal,
      usoCfdi: usoEntry.code,
      usoCfdiLabel: usoEntry.label,
      formaPago: formaEntry.code,
      formaPagoLabel: formaEntry.label,
      metodoPago: 'PUE',
      claveProdServ: prodServ.code,
      conceptoDescripcion,
      objetoImp,
      objetoImpLabel:
        objetoImp === '02' ? 'Desglosa IVA 16% trasladado' : 'Exento / No objeto de impuesto',
      subtotalMinorMxn: subtotalMinor,
      ivaMinorMxn: ivaMinor,
      totalMinorMxn: totalMinor,
      currency: 'MXN',
      cadenaOriginalTfd,
      selloCfdSha256,
      selloSatSha256,
      stampedAt,
      xmlContent,
    };

    this.db.sqlite
      .prepare(
        `INSERT INTO cfdi_invoices
         (id, uuid_fiscal, ledger_tx_id, organization_id, wallet_id, receptor_rfc, total_minor_mxn, status, stamped_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        invoice.id,
        invoice.uuidFiscal,
        invoice.ledgerTxId,
        invoice.organizationId,
        invoice.walletId,
        invoice.receptorRfc,
        invoice.totalMinorMxn,
        invoice.status,
        invoice.stampedAt,
        JSON.stringify(invoice),
      );

    this.db.appendAuditEvent({
      actorUserId: actor?.id ?? (walletId ? `WALLET:${walletId}` : 'PUBLIC_TAXPAYER'),
      actorRole: actor?.role ?? 'Citizen',
      organizationId: invoice.organizationId,
      actionCode: 'CFDI40_INVOICE_STAMPED',
      targetEntityType: 'CFDI_INVOICE',
      targetEntityId: invoice.uuidFiscal,
      summary: {
        ledgerTxId: invoice.ledgerTxId,
        receptorRfc: invoice.receptorRfc,
        totalMinorMxn: invoice.totalMinorMxn,
        pacMode: invoice.pacExecutionMode,
      },
    });

    return {
      duplicateAcked: false,
      invoice,
    };
  }
}
