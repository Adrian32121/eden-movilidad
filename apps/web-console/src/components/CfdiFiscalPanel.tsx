import { humanizeLedgerTxType } from '@eden/ui-3d-fleet';
import {
  CheckCircle,
  DownloadSimple,
  FileCode,
  FileText,
  Receipt,
  ShieldCheck,
  X,
} from '@phosphor-icons/react';
import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface SatCatalogOption {
  code: string;
  label: string;
  appliesTo: 'FISICA' | 'MORAL' | 'BOTH';
}

interface SatUsoOption {
  code: string;
  label: string;
  allowedRegimes: string[];
}

interface BillableTxItem {
  id: string;
  txType: string;
  amountMinorMxn: number;
  organizationId: string | null;
  createdAt: string;
  alreadyStampedUuid: string | null;
}

export interface ConsoleCfdiInvoiceSummary {
  id: string;
  uuidFiscal: string;
  serie: string;
  folio: string;
  ledgerTxId: string;
  ledgerTxType: string;
  receptorRfc: string;
  receptorNombre: string;
  receptorRegimenFiscal: string;
  receptorRegimenLabel: string;
  receptorDomicilioFiscalCp: string;
  usoCfdi: string;
  usoCfdiLabel: string;
  formaPagoLabel: string;
  conceptoDescripcion: string;
  objetoImpLabel: string;
  subtotalMinorMxn: number;
  ivaMinorMxn: number;
  totalMinorMxn: number;
  selloCfdSha256: string;
  stampedAt: string;
  xmlContent: string;
}

interface CfdiFiscalPanelProps {
  apiBase: string;
  token: string | null;
  organizationName: string | null;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

function formatMxn(minorMxn: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
  }).format(minorMxn / 100);
}

export function CfdiFiscalPanel({
  apiBase,
  token,
  organizationName,
  onNotify,
  onError,
}: CfdiFiscalPanelProps) {
  const [openModal, setOpenModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [executionModeLabel, setExecutionModeLabel] = useState(
    'Timbrado Fiscal Determinista Local (Sello SHA-256)',
  );
  const [regimenes, setRegimenes] = useState<SatCatalogOption[]>([]);
  const [usos, setUsos] = useState<SatUsoOption[]>([]);
  const [billableTxs, setBillableTxs] = useState<BillableTxItem[]>([]);
  const [invoices, setInvoices] = useState<ConsoleCfdiInvoiceSummary[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<ConsoleCfdiInvoiceSummary | null>(null);

  const [selectedTxId, setSelectedTxId] = useState('');
  const [receptorRfc, setReceptorRfc] = useState('GXT1804129K2');
  const [receptorNombre, setReceptorNombre] = useState(
    (organizationName ?? 'GRUPO XINANTECATL TRANSPORTE DEL VALLE').toUpperCase(),
  );
  const [receptorCp, setReceptorCp] = useState('50000');
  const [regimenFiscal, setRegimenFiscal] = useState('601');
  const [usoCfdi, setUsoCfdi] = useState('G03');
  const [formaPago, setFormaPago] = useState<'04' | '28' | '03'>('03');

  const refreshFiscalData = useCallback(async () => {
    if (!token) return;
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [catRes, invRes] = await Promise.all([
        fetch(`${apiBase}/api/v1/billing/cfdi/catalogs`, { headers }),
        fetch(`${apiBase}/api/v1/billing/cfdi`, { headers }),
      ]);
      if (catRes.ok) {
        const cat = (await catRes.json()) as {
          executionModeLabel: string;
          regimenesFiscales: SatCatalogOption[];
          usosCfdi: SatUsoOption[];
          billableTransactions: BillableTxItem[];
        };
        setExecutionModeLabel(cat.executionModeLabel);
        setRegimenes(cat.regimenesFiscales);
        setUsos(cat.usosCfdi);
        setBillableTxs(cat.billableTransactions);
        if (!selectedTxId && cat.billableTransactions[0]) {
          const firstUnstamped =
            cat.billableTransactions.find((t) => !t.alreadyStampedUuid) ??
            cat.billableTransactions[0];
          setSelectedTxId(firstUnstamped.id);
        }
      }
      if (invRes.ok) {
        const invData = (await invRes.json()) as { invoices: ConsoleCfdiInvoiceSummary[] };
        setInvoices(invData.invoices);
        if (invData.invoices[0] && !selectedInvoice) {
          setSelectedInvoice(invData.invoices[0]);
        }
      }
    } catch {
      // Silencioso en precarga
    }
  }, [apiBase, token, selectedTxId, selectedInvoice]);

  useEffect(() => {
    void refreshFiscalData();
  }, [refreshFiscalData]);

  const applyPreset = (kind: 'CONCESSIONAIRE' | 'GOVERNMENT' | 'GENERIC') => {
    if (kind === 'CONCESSIONAIRE') {
      setReceptorRfc('GXT1804129K2');
      setReceptorNombre(
        (organizationName ?? 'GRUPO XINANTECATL TRANSPORTE DEL VALLE').toUpperCase(),
      );
      setReceptorCp('50000');
      setRegimenFiscal('601');
      setUsoCfdi('G03');
      setFormaPago('03');
    } else if (kind === 'GOVERNMENT') {
      setReceptorRfc('GEM8501012M8');
      setReceptorNombre('GOBIERNO MUNICIPAL DE MOVILIDAD METROPOLITANA');
      setReceptorCp('50000');
      setRegimenFiscal('603');
      setUsoCfdi('G03');
      setFormaPago('03');
    } else {
      setReceptorRfc('XAXX010101000');
      setReceptorNombre('PUBLICO EN GENERAL');
      setReceptorCp('50000');
      setRegimenFiscal('616');
      setUsoCfdi('S01');
      setFormaPago('04');
    }
  };

  const handleStampCfdi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTxId) {
      onError('Seleccione primero una partida confirmada del libro mayor.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/v1/billing/cfdi/stamp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          ledgerTxId: selectedTxId,
          receptorRfc: receptorRfc.trim().toUpperCase(),
          receptorNombre: receptorNombre.trim().toUpperCase(),
          receptorRegimenFiscal: regimenFiscal,
          receptorDomicilioFiscalCp: receptorCp.trim(),
          usoCfdi,
          formaPago,
        }),
      });
      const payload = (await res.json()) as {
        duplicateAcked?: boolean;
        invoice?: ConsoleCfdiInvoiceSummary;
        title?: string;
        detail?: string;
      };
      if (!res.ok || !payload.invoice) {
        throw new Error(payload.detail ?? payload.title ?? 'Error al timbrar CFDI 4.0');
      }
      setSelectedInvoice(payload.invoice);
      await refreshFiscalData();
      onNotify(
        payload.duplicateAcked
          ? `Comprobante CFDI 4.0 recuperado sin duplicar (${payload.invoice.uuidFiscal}).`
          : `CFDI 4.0 timbrado con éxito (${payload.invoice.uuidFiscal}).`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error fiscal SAT CFDI 4.0');
    } finally {
      setLoading(false);
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadFiscalSummaryText = (inv: ConsoleCfdiInvoiceSummary) => {
    const summary = [
      'COMPROBANTE FISCAL DIGITAL POR INTERNET — CFDI 4.0 (ANEXO 20 SAT)',
      '====================================================================',
      `Serie y Folio:       ${inv.serie}-${inv.folio}`,
      `Folio Fiscal (UUID): ${inv.uuidFiscal}`,
      `Fecha de Timbrado:   ${inv.stampedAt}`,
      `Receptor RFC:        ${inv.receptorRfc}`,
      `Nombre Fiscal:       ${inv.receptorNombre}`,
      `Régimen Fiscal:      ${inv.receptorRegimenFiscal} — ${inv.receptorRegimenLabel}`,
      `Código Postal:       ${inv.receptorDomicilioFiscalCp}`,
      `Uso del CFDI:        ${inv.usoCfdi} — ${inv.usoCfdiLabel}`,
      `Forma de Pago:       ${inv.formaPagoLabel} (Pago en una sola exhibición)`,
      '--------------------------------------------------------------------',
      `Concepto:            ${inv.conceptoDescripcion}`,
      `Régimen de Impuesto: ${inv.objetoImpLabel}`,
      `Subtotal:            ${formatMxn(inv.subtotalMinorMxn)}`,
      `IVA Trasladado 16%:  ${formatMxn(inv.ivaMinorMxn)}`,
      `Total Facturado:     ${formatMxn(inv.totalMinorMxn)} MXN`,
      '--------------------------------------------------------------------',
      `Sello Digital CFD:   ${inv.selloCfdSha256}`,
    ].join('\n');
    downloadFile(`Resumen_Fiscal_${inv.uuidFiscal}.txt`, summary, 'text/plain;charset=utf-8');
  };

  const compatibleUsos = usos.filter((u) => u.allowedRegimes.includes(regimenFiscal));
  const totalFacturadoMinor = invoices.reduce((acc, inv) => acc + inv.totalMinorMxn, 0);

  return (
    <>
      {/* Tarjeta compacta en el riel comercial (Divulgación progresiva ISO 9241: cero saturación) */}
      <div className="eden-card flex flex-col gap-2 p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Receipt size={16} style={{ color: 'var(--accent-eden)' }} />
            Facturación Fiscal CFDI 4.0 (SAT)
          </div>
          <span
            className="eden-badge font-mono-num"
            style={{
              backgroundColor: 'var(--accent-eden-tint)',
              color: 'var(--accent-eden-ink)',
            }}
          >
            {invoices.length} timbradas
          </span>
        </div>

        <div className="flex items-baseline justify-between">
          <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
            {billableTxs.filter((t) => !t.alreadyStampedUuid).length} partidas confirmadas listas
          </div>
          <div className="font-mono-num text-xs font-bold">
            {formatMxn(totalFacturadoMinor)}
          </div>
        </div>

        <button
          type="button"
          className="eden-btn-primary flex items-center justify-center gap-1.5 text-xs"
          onClick={() => {
            void refreshFiscalData();
            setOpenModal(true);
          }}
        >
          <FileText size={15} />
          Abrir Bóveda y Timbrado CFDI 4.0
        </button>
      </div>

      {/* Ventana Flotante de Vidrio Óptico en Portal (100vw × 100vh sobre el Mapa 3D, fuera del backdrop-filter del aside) */}
      {openModal &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Facturación Electrónica Mexicana CFDI 4.0"
            className="pointer-events-auto fixed inset-0 z-[90] flex items-center justify-center p-4"
            style={{
              backgroundColor: 'rgba(5, 8, 14, 0.58)',
              backdropFilter: 'blur(10px)',
            }}
          >
          <div className="eden-panel flex max-h-[88vh] w-full max-w-3xl flex-col gap-4 overflow-y-auto rounded-[26px] p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div
                  className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase"
                  style={{ color: 'var(--accent-eden-ink)' }}
                >
                  <ShieldCheck size={15} />
                  Anexo 20 SAT · {executionModeLabel}
                </div>
                <h3 className="m-0 mt-0.5 text-lg font-extrabold">
                  Facturación Electrónica CFDI 4.0
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar ventana fiscal"
                onClick={() => setOpenModal(false)}
                className="eden-btn-secondary flex h-10 w-10 items-center justify-center p-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Columna Izquierda: Captura ergonómica asistida */}
              <form className="eden-card flex flex-col gap-2.5 p-3.5" onSubmit={handleStampCfdi}>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyPreset('CONCESSIONAIRE')}
                    className="eden-btn-secondary min-h-[34px] px-2.5 py-1 text-[11px]"
                  >
                    Concesionario B2B
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('GOVERNMENT')}
                    className="eden-btn-secondary min-h-[34px] px-2.5 py-1 text-[11px]"
                  >
                    Gobierno Municipal B2G
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('GENERIC')}
                    className="eden-btn-secondary min-h-[34px] px-2.5 py-1 text-[11px]"
                  >
                    Público en General
                  </button>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="cfdi-tx-select" className="text-[11px] font-semibold">
                    Movimiento confirmado en Libro Mayor
                  </label>
                  <select
                    id="cfdi-tx-select"
                    className="eden-input text-xs"
                    value={selectedTxId}
                    onChange={(e) => setSelectedTxId(e.target.value)}
                  >
                    {billableTxs.length === 0 && (
                      <option value="">Sin movimientos confirmados disponibles</option>
                    )}
                    {billableTxs.map((tx) => (
                      <option key={tx.id} value={tx.id}>
                        {humanizeLedgerTxType(tx.txType)} · {formatMxn(tx.amountMinorMxn)} (
                        {tx.alreadyStampedUuid ? 'Ya timbrado' : 'Disponible'})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 flex flex-col gap-1">
                    <label htmlFor="cfdi-rfc" className="text-[11px] font-semibold">
                      RFC del Receptor
                    </label>
                    <input
                      id="cfdi-rfc"
                      className="eden-input font-mono-num text-xs uppercase"
                      maxLength={13}
                      value={receptorRfc}
                      onChange={(e) => setReceptorRfc(e.target.value.toUpperCase())}
                      required
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cfdi-cp" className="text-[11px] font-semibold">
                      C.P. Fiscal
                    </label>
                    <input
                      id="cfdi-cp"
                      className="eden-input font-mono-num text-xs"
                      maxLength={5}
                      inputMode="numeric"
                      value={receptorCp}
                      onChange={(e) => setReceptorCp(e.target.value.replace(/\D/g, ''))}
                      required
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="cfdi-nombre" className="text-[11px] font-semibold">
                    Denominación o Nombre Fiscal (sin régimen societario)
                  </label>
                  <input
                    id="cfdi-nombre"
                    className="eden-input text-xs uppercase"
                    value={receptorNombre}
                    onChange={(e) => setReceptorNombre(e.target.value.toUpperCase())}
                    required
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="cfdi-regimen" className="text-[11px] font-semibold">
                    Régimen Fiscal SAT
                  </label>
                  <select
                    id="cfdi-regimen"
                    className="eden-input text-xs"
                    value={regimenFiscal}
                    onChange={(e) => {
                      const nextReg = e.target.value;
                      setRegimenFiscal(nextReg);
                      const validUso = usos.find(
                        (u) => u.code === usoCfdi && u.allowedRegimes.includes(nextReg),
                      );
                      if (!validUso) {
                        const fallback = usos.find((u) => u.allowedRegimes.includes(nextReg));
                        if (fallback) setUsoCfdi(fallback.code);
                      }
                    }}
                  >
                    {regimenes.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.code} — {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cfdi-uso" className="text-[11px] font-semibold">
                      Uso del CFDI
                    </label>
                    <select
                      id="cfdi-uso"
                      className="eden-input text-xs"
                      value={usoCfdi}
                      onChange={(e) => setUsoCfdi(e.target.value)}
                    >
                      {compatibleUsos.map((u) => (
                        <option key={u.code} value={u.code}>
                          {u.code} — {u.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="cfdi-forma" className="text-[11px] font-semibold">
                      Forma de Pago
                    </label>
                    <select
                      id="cfdi-forma"
                      className="eden-input text-xs"
                      value={formaPago}
                      onChange={(e) => setFormaPago(e.target.value as '04' | '28' | '03')}
                    >
                      <option value="03">Transferencia SPEI</option>
                      <option value="04">Tarjeta de crédito</option>
                      <option value="28">Tarjeta de débito</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || !selectedTxId}
                  className="eden-btn-primary mt-1 text-xs"
                >
                  {loading ? 'Validando ante catálogos SAT...' : 'Timbrar Comprobante CFDI 4.0'}
                </button>
              </form>

              {/* Columna Derecha: Vista Editorial del Comprobante Timbrado y Descarga XML */}
              <div className="flex flex-col gap-3">
                {selectedInvoice ? (
                  <div className="eden-card flex flex-col gap-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className="eden-badge"
                        style={{
                          backgroundColor: 'var(--status-ok-tint)',
                          color: 'var(--accent-eden-ink)',
                        }}
                      >
                        <CheckCircle size={13} />
                        Vigente · {selectedInvoice.serie}-{selectedInvoice.folio}
                      </span>
                      <span
                        className="shrink-0 font-mono-num text-[11px] whitespace-nowrap"
                        style={{ color: 'var(--ink-secondary)' }}
                      >
                        CFDI 4.0
                      </span>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                        Total Facturado (Pago en una sola exhibición)
                      </div>
                      <div
                        className="font-display-hero text-[38px]"
                        style={{ color: 'var(--accent-eden-ink)' }}
                      >
                        {formatMxn(selectedInvoice.totalMinorMxn)}
                      </div>
                      <div className="font-mono-num text-xs" style={{ color: 'var(--ink-secondary)' }}>
                        Subtotal {formatMxn(selectedInvoice.subtotalMinorMxn)} + IVA 16%{' '}
                        {formatMxn(selectedInvoice.ivaMinorMxn)}
                      </div>
                    </div>

                    <div
                      className="flex flex-col gap-1 border-t pt-2.5 text-xs"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="font-bold">{selectedInvoice.receptorNombre}</div>
                      <div className="font-mono-num text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                        RFC: {selectedInvoice.receptorRfc} · C.P.{' '}
                        {selectedInvoice.receptorDomicilioFiscalCp}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                        {selectedInvoice.receptorRegimenLabel} · Uso: {selectedInvoice.usoCfdiLabel}
                      </div>
                      <div className="mt-1 font-mono-num text-[11px]">
                        UUID Fiscal: <strong>{selectedInvoice.uuidFiscal}</strong>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        className="eden-btn-primary flex items-center justify-center gap-1.5 text-xs"
                        onClick={() =>
                          downloadFile(
                            `CFDI40_${selectedInvoice.serie}_${selectedInvoice.folio}_${selectedInvoice.uuidFiscal}.xml`,
                            selectedInvoice.xmlContent,
                            'application/xml;charset=utf-8',
                          )
                        }
                      >
                        <FileCode size={16} />
                        Descargar XML
                      </button>
                      <button
                        type="button"
                        className="eden-btn-secondary flex items-center justify-center gap-1.5 text-xs"
                        onClick={() => downloadFiscalSummaryText(selectedInvoice)}
                      >
                        <DownloadSimple size={16} />
                        Resumen Fiscal
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="eden-card flex flex-1 items-center justify-center p-6 text-center text-xs"
                    style={{ color: 'var(--ink-secondary)' }}
                  >
                    Seleccione un movimiento confirmado a la izquierda para timbrar y descargar su
                    XML oficial CFDI 4.0 y sello digital SHA-256.
                  </div>
                )}

                {invoices.length > 1 && (
                  <div className="eden-card flex max-h-36 flex-col gap-1 overflow-y-auto p-2.5 text-xs">
                    <div className="text-[11px] font-bold" style={{ color: 'var(--ink-secondary)' }}>
                      Historial de comprobantes emitidos
                    </div>
                    {invoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => setSelectedInvoice(inv)}
                        className="flex cursor-pointer items-center justify-between rounded-lg border-0 bg-transparent px-2 py-1.5 text-left hover:bg-white/5"
                        style={{ color: 'var(--ink-primary)' }}
                      >
                        <span className="truncate font-mono-num text-[11px]">
                          {inv.receptorRfc} · {inv.uuidFiscal.slice(0, 8)}
                        </span>
                        <span className="font-mono-num font-bold">
                          {formatMxn(inv.totalMinorMxn)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
