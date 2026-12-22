import { humanizeLedgerTxType } from '@eden/ui-3d-fleet';
import {
  CheckCircle,
  Copy,
  DownloadSimple,
  FileCode,
  Receipt,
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
  inline?: boolean;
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
  inline = false,
  onNotify,
  onError,
}: CfdiFiscalPanelProps) {
  const [openModal, setOpenModal] = useState(false);
  const [cfdiTab, setCfdiTab] = useState<'stamp' | 'receipt'>('stamp');
  const [copiedUuid, setCopiedUuid] = useState(false);
  const [loading, setLoading] = useState(false);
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
          regimenesFiscales: SatCatalogOption[];
          usosCfdi: SatUsoOption[];
          billableTransactions: BillableTxItem[];
        };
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
      // Precarga silenciosa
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
      onError('Seleccione una partida confirmada.');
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
      setCfdiTab('receipt');
      await refreshFiscalData();
      onNotify(`CFDI 4.0 timbrado (${payload.invoice.uuidFiscal.slice(0, 13)}).`);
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
      'COMPROBANTE FISCAL DIGITAL — CFDI 4.0 SAT',
      `Serie-Folio: ${inv.serie}-${inv.folio}`,
      `UUID: ${inv.uuidFiscal}`,
      `Fecha: ${inv.stampedAt}`,
      `RFC: ${inv.receptorRfc} · ${inv.receptorNombre}`,
      `Régimen: ${inv.receptorRegimenFiscal} — ${inv.receptorRegimenLabel}`,
      `Uso: ${inv.usoCfdi} — ${inv.usoCfdiLabel}`,
      `Subtotal: ${formatMxn(inv.subtotalMinorMxn)} | IVA 16%: ${formatMxn(inv.ivaMinorMxn)} | Total: ${formatMxn(inv.totalMinorMxn)} MXN`,
    ].join('\n');
    downloadFile(`Resumen_Fiscal_${inv.uuidFiscal}.txt`, summary, 'text/plain;charset=utf-8');
  };

  const copyUuid = async (uuid: string) => {
    try {
      await navigator.clipboard.writeText(uuid);
      setCopiedUuid(true);
      setTimeout(() => setCopiedUuid(false), 1800);
    } catch {
      // ignore
    }
  };

  const compatibleUsos = usos.filter((u) => u.allowedRegimes.includes(regimenFiscal));

  const renderBentoContent = () => (
    <div className="flex flex-col gap-2.5">
      <div role="tablist" aria-label="Secciones CFDI 4.0" className="glass-tablist">
        <button
          type="button"
          role="tab"
          aria-selected={cfdiTab === 'stamp'}
          onClick={() => setCfdiTab('stamp')}
          className="glass-tab"
        >
          Timbrar SAT
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={cfdiTab === 'receipt'}
          onClick={() => setCfdiTab('receipt')}
          className="glass-tab"
        >
          Comprobante ({invoices.length})
        </button>
      </div>

      {cfdiTab === 'stamp' ? (
        <form className="flex flex-col gap-2" onSubmit={handleStampCfdi}>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('CONCESSIONAIRE')}
              className="eden-btn-secondary min-h-[32px] px-2 py-1 text-[11px]"
            >
              Empresa
            </button>
            <button
              type="button"
              onClick={() => applyPreset('GOVERNMENT')}
              className="eden-btn-secondary min-h-[32px] px-2 py-1 text-[11px]"
            >
              Gobierno
            </button>
            <button
              type="button"
              onClick={() => applyPreset('GENERIC')}
              className="eden-btn-secondary min-h-[32px] px-2 py-1 text-[11px]"
            >
              General
            </button>
          </div>

          <select
            aria-label="Partida confirmada"
            className="eden-input text-xs"
            value={selectedTxId}
            onChange={(e) => setSelectedTxId(e.target.value)}
          >
            {billableTxs.length === 0 && <option value="">Sin partidas disponibles</option>}
            {billableTxs.map((tx) => (
              <option key={tx.id} value={tx.id}>
                {humanizeLedgerTxType(tx.txType)} · {formatMxn(tx.amountMinorMxn)}
                {tx.alreadyStampedUuid ? ' · Timbrado' : ''}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-3 gap-1.5">
            <input
              aria-label="RFC del Receptor"
              placeholder="RFC Receptor"
              className="eden-input col-span-2 font-mono-num text-xs uppercase"
              maxLength={13}
              value={receptorRfc}
              onChange={(e) => setReceptorRfc(e.target.value.toUpperCase())}
              required
            />
            <input
              aria-label="Código Postal Fiscal"
              placeholder="C.P."
              className="eden-input font-mono-num text-xs"
              maxLength={5}
              inputMode="numeric"
              value={receptorCp}
              onChange={(e) => setReceptorCp(e.target.value.replace(/\D/g, ''))}
              required
            />
          </div>

          <input
            aria-label="Razón Social"
            placeholder="Nombre o Razón Social"
            className="eden-input text-xs uppercase"
            value={receptorNombre}
            onChange={(e) => setReceptorNombre(e.target.value.toUpperCase())}
            required
          />

          <select
            aria-label="Régimen Fiscal SAT"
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

          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="Uso del CFDI"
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

            <select
              aria-label="Forma de Pago"
              className="eden-input text-xs"
              value={formaPago}
              onChange={(e) => setFormaPago(e.target.value as '04' | '28' | '03')}
            >
              <option value="03">SPEI</option>
              <option value="04">Crédito</option>
              <option value="28">Débito</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={loading || !selectedTxId}
            className="eden-btn-primary text-xs"
          >
            {loading ? 'Timbrando...' : 'Timbrar CFDI 4.0'}
          </button>
        </form>
      ) : selectedInvoice ? (
        <div className="eden-card flex flex-col gap-2.5 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--accent-eden-ink)' }}>
              <CheckCircle size={15} weight="fill" />
              CFDI 4.0 Timbrado
            </span>
            <span className="font-mono-num text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
              {selectedInvoice.serie}-{selectedInvoice.folio}
            </span>
          </div>

          <div className="flex items-baseline justify-between">
            <div className="font-display-hero text-[32px]" style={{ color: 'var(--accent-eden-ink)' }}>
              {formatMxn(selectedInvoice.totalMinorMxn)}
            </div>
            <span className="font-mono-num text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
              IVA {formatMxn(selectedInvoice.ivaMinorMxn)}
            </span>
          </div>

          <div className="flex flex-col gap-1 border-t pt-2 text-[11px]" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--ink-tertiary)' }}>UUID</span>
              <span className="flex items-center gap-1 font-mono-num">
                {selectedInvoice.uuidFiscal.slice(0, 18)}…
                <button
                  type="button"
                  aria-label="Copiar UUID fiscal"
                  onClick={() => void copyUuid(selectedInvoice.uuidFiscal)}
                  className="cursor-pointer border-0 bg-transparent p-0.5"
                  style={{ color: 'var(--accent-eden-ink)' }}
                >
                  {copiedUuid ? <CheckCircle size={13} /> : <Copy size={13} />}
                </button>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--ink-tertiary)' }}>RFC</span>
              <span className="font-mono-num font-semibold">{selectedInvoice.receptorRfc}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className="eden-btn-primary flex items-center justify-center gap-1 text-xs"
              onClick={() =>
                downloadFile(
                  `CFDI40_${selectedInvoice.serie}_${selectedInvoice.folio}.xml`,
                  selectedInvoice.xmlContent,
                  'application/xml;charset=utf-8',
                )
              }
            >
              <FileCode size={15} />
              XML SAT
            </button>
            <button
              type="button"
              className="eden-btn-secondary flex items-center justify-center gap-1 text-xs"
              onClick={() => downloadFiscalSummaryText(selectedInvoice)}
            >
              <DownloadSimple size={15} />
              Resumen
            </button>
          </div>

          {invoices.length > 1 && (
            <div className="flex max-h-24 flex-col gap-1 overflow-y-auto border-t pt-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
              {invoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => setSelectedInvoice(inv)}
                  className="flex cursor-pointer items-center justify-between rounded-lg border-0 bg-transparent px-1.5 py-1 text-left text-[11px] hover:bg-white/10"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  <span className="font-mono-num">{inv.receptorRfc} · {inv.uuidFiscal.slice(0, 8)}</span>
                  <span className="font-mono-num font-bold">{formatMxn(inv.totalMinorMxn)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="eden-card p-4 text-center text-xs" style={{ color: 'var(--ink-secondary)' }}>
          Sin comprobantes emitidos aún.
        </div>
      )}
    </div>
  );

  if (inline) {
    return renderBentoContent();
  }

  return (
    <>
      <div className="eden-card flex items-center justify-between gap-2 p-2.5">
        <div className="flex items-center gap-2 text-xs font-bold">
          <Receipt size={16} style={{ color: 'var(--accent-eden)' }} />
          <span>CFDI 4.0 SAT ({invoices.length})</span>
        </div>
        <button
          type="button"
          className="eden-btn-primary px-3 py-1 text-xs"
          onClick={() => {
            void refreshFiscalData();
            setOpenModal(true);
          }}
        >
          Facturar
        </button>
      </div>

      {openModal &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Facturación CFDI 4.0"
            className="pointer-events-auto fixed inset-0 z-[90] flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(4, 8, 16, 0.18)' }}
          >
            <div className="eden-panel flex max-h-[86vh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-[24px] p-4">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-sm font-extrabold">Facturación CFDI 4.0 SAT</h3>
                <button
                  type="button"
                  aria-label="Cerrar ventana fiscal"
                  onClick={() => setOpenModal(false)}
                  className="eden-btn-secondary flex h-8 w-8 items-center justify-center p-0"
                >
                  <X size={15} />
                </button>
              </div>
              {renderBentoContent()}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
