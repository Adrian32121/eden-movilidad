import { humanizeLedgerTxType } from '@eden/ui-3d-fleet';
import {
  CheckCircle,
  DownloadSimple,
  FileCode,
  Receipt,
  ShieldCheck,
  X,
} from '@phosphor-icons/react';
import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface SatCatalogOption {
  code: string;
  label: string;
}

interface SatUsoOption {
  code: string;
  label: string;
  allowedRegimes: string[];
}

interface BillableWalletTx {
  id: string;
  txType: string;
  amountMinorMxn: number;
  createdAt: string;
  alreadyStampedUuid: string | null;
}

interface CitizenCfdiInvoice {
  id: string;
  uuidFiscal: string;
  serie: string;
  folio: string;
  receptorRfc: string;
  receptorNombre: string;
  receptorRegimenLabel: string;
  receptorDomicilioFiscalCp: string;
  usoCfdiLabel: string;
  formaPagoLabel: string;
  conceptoDescripcion: string;
  subtotalMinorMxn: number;
  ivaMinorMxn: number;
  totalMinorMxn: number;
  stampedAt: string;
  xmlContent: string;
}

interface CitizenCfdiSheetProps {
  apiBase: string;
  walletId: string;
  onNotify: (msg: string) => void;
}

function formatMxn(minorMxn: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
  }).format(minorMxn / 100);
}

export function CitizenCfdiSheet({ apiBase, walletId, onNotify }: CitizenCfdiSheetProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [regimenes, setRegimenes] = useState<SatCatalogOption[]>([]);
  const [usos, setUsos] = useState<SatUsoOption[]>([]);
  const [txs, setTxs] = useState<BillableWalletTx[]>([]);
  const [invoices, setInvoices] = useState<CitizenCfdiInvoice[]>([]);
  const [activeInvoice, setActiveInvoice] = useState<CitizenCfdiInvoice | null>(null);

  const [selectedTxId, setSelectedTxId] = useState('');
  const [rfc, setRfc] = useState('XAXX010101000');
  const [nombre, setNombre] = useState('PUBLICO EN GENERAL');
  const [cp, setCp] = useState('50000');
  const [regimen, setRegimen] = useState('616');
  const [uso, setUso] = useState('S01');

  const loadData = useCallback(async () => {
    try {
      const q = `walletId=${encodeURIComponent(walletId)}`;
      const [catRes, invRes] = await Promise.all([
        fetch(`${apiBase}/api/v1/billing/cfdi/catalogs?${q}`),
        fetch(`${apiBase}/api/v1/billing/cfdi?${q}`),
      ]);
      if (catRes.ok) {
        const cat = (await catRes.json()) as {
          regimenesFiscales: SatCatalogOption[];
          usosCfdi: SatUsoOption[];
          billableTransactions: BillableWalletTx[];
        };
        setRegimenes(cat.regimenesFiscales);
        setUsos(cat.usosCfdi);
        setTxs(cat.billableTransactions);
        if (!selectedTxId && cat.billableTransactions[0]) {
          const next =
            cat.billableTransactions.find((t) => !t.alreadyStampedUuid) ??
            cat.billableTransactions[0];
          setSelectedTxId(next.id);
        }
      }
      if (invRes.ok) {
        const inv = (await invRes.json()) as { invoices: CitizenCfdiInvoice[] };
        setInvoices(inv.invoices);
        if (inv.invoices[0] && !activeInvoice) {
          setActiveInvoice(inv.invoices[0]);
        }
      }
    } catch {
      // Silencioso sin conexión
    }
  }, [apiBase, walletId, selectedTxId, activeInvoice]);

  useEffect(() => {
    if (open) {
      void loadData();
    }
  }, [open, loadData]);

  const applyCitizenPreset = (mode: 'PUBLICO' | 'RESICO_FISICA') => {
    setErrorMsg(null);
    if (mode === 'PUBLICO') {
      setRfc('XAXX010101000');
      setNombre('PUBLICO EN GENERAL');
      setCp('50000');
      setRegimen('616');
      setUso('S01');
    } else {
      setRfc('GOMA9205147H2');
      setNombre('ADRIAN GONZALEZ MARTINEZ');
      setCp('50080');
      setRegimen('626');
      setUso('G03');
    }
  };

  const handleStamp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTxId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${apiBase}/api/v1/billing/cfdi/stamp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ledgerTxId: selectedTxId,
          receptorRfc: rfc.trim().toUpperCase(),
          receptorNombre: nombre.trim().toUpperCase(),
          receptorRegimenFiscal: regimen,
          receptorDomicilioFiscalCp: cp.trim(),
          usoCfdi: uso,
          formaPago: '04',
        }),
      });
      const data = (await res.json()) as {
        invoice?: CitizenCfdiInvoice;
        detail?: string;
        title?: string;
      };
      if (!res.ok || !data.invoice) {
        throw new Error(data.detail ?? data.title ?? 'No fue posible timbrar el comprobante.');
      }
      setActiveInvoice(data.invoice);
      await loadData();
      onNotify(`Factura CFDI 4.0 emitida (${data.invoice.uuidFiscal.slice(0, 8)}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al validar datos fiscales SAT.');
    } finally {
      setLoading(false);
    }
  };

  const downloadFile = (name: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const compatibleUsos = usos.filter((u) => u.allowedRegimes.includes(regimen));

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="glass-nested civic-transition flex min-h-[48px] w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-xs font-extrabold"
      >
        <span className="flex items-center gap-2">
          <Receipt size={18} style={{ color: 'var(--accent-eden)' }} />
          Facturar recargas electrónicas (CFDI 4.0 SAT)
        </span>
        <span
          className="rounded-full px-2.5 py-0.5 font-mono-tabular text-[11px]"
          style={{ backgroundColor: 'var(--accent-eden-soft)', color: 'var(--accent-eden)' }}
        >
          XML oficial
        </span>
      </button>

      {open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Facturación CFDI 4.0 de Movilidad"
            className="pointer-events-auto fixed inset-0 z-[90] flex items-end justify-center p-3 sm:items-center"
            style={{
              backgroundColor: 'rgba(11, 18, 28, 0.48)',
              backdropFilter: 'blur(10px)',
            }}
          >
          <div className="glass-sheet civic-scroll flex max-h-[86vh] w-full max-w-lg flex-col gap-3.5 overflow-y-auto rounded-[28px] p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div
                  className="flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase"
                  style={{ color: 'var(--accent-eden)' }}
                >
                  <ShieldCheck size={14} />
                  Comprobante Fiscal SAT CFDI 4.0
                </div>
                <h3 className="m-0 mt-0.5 text-base font-extrabold">
                  Facturar recargas y viajes
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar facturación"
                onClick={() => setOpen(false)}
                className="civic-panel flex h-10 w-10 cursor-pointer items-center justify-center rounded-full p-0"
              >
                <X size={18} />
              </button>
            </div>

            {errorMsg && (
              <div
                className="rounded-2xl p-3 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--status-critical-bg)',
                  color: 'var(--status-critical)',
                }}
              >
                {errorMsg}
              </div>
            )}

            <form className="glass-nested flex flex-col gap-2.5 p-3.5" onSubmit={handleStamp}>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => applyCitizenPreset('PUBLICO')}
                  className="civic-panel min-h-[38px] flex-1 cursor-pointer rounded-xl text-[11px] font-bold"
                >
                  Público en General (1 clic)
                </button>
                <button
                  type="button"
                  onClick={() => applyCitizenPreset('RESICO_FISICA')}
                  className="civic-panel min-h-[38px] flex-1 cursor-pointer rounded-xl text-[11px] font-bold"
                >
                  Persona Física / RESICO
                </button>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="cit-cfdi-tx" className="text-[11px] font-bold">
                  Recarga o movimiento confirmado
                </label>
                <select
                  id="cit-cfdi-tx"
                  className="civic-panel min-h-[44px] rounded-xl px-3 text-xs font-medium"
                  value={selectedTxId}
                  onChange={(e) => setSelectedTxId(e.target.value)}
                >
                  {txs.map((tx) => (
                    <option key={tx.id} value={tx.id}>
                      {humanizeLedgerTxType(tx.txType)} · {formatMxn(tx.amountMinorMxn)} (
                      {tx.alreadyStampedUuid ? 'Facturado' : 'Disponible'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 flex flex-col gap-1">
                  <label htmlFor="cit-cfdi-rfc" className="text-[11px] font-bold">
                    RFC
                  </label>
                  <input
                    id="cit-cfdi-rfc"
                    className="civic-panel min-h-[42px] rounded-xl px-3 font-mono-tabular text-xs uppercase"
                    maxLength={13}
                    value={rfc}
                    onChange={(e) => setRfc(e.target.value.toUpperCase())}
                    required
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="cit-cfdi-cp" className="text-[11px] font-bold">
                    C.P. Fiscal
                  </label>
                  <input
                    id="cit-cfdi-cp"
                    className="civic-panel min-h-[42px] rounded-xl px-3 font-mono-tabular text-xs"
                    maxLength={5}
                    inputMode="numeric"
                    value={cp}
                    onChange={(e) => setCp(e.target.value.replace(/\D/g, ''))}
                    required
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="cit-cfdi-name" className="text-[11px] font-bold">
                  Nombre completo o razón social
                </label>
                <input
                  id="cit-cfdi-name"
                  className="civic-panel min-h-[42px] rounded-xl px-3 text-xs uppercase"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value.toUpperCase())}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor="cit-cfdi-reg" className="text-[11px] font-bold">
                    Régimen Fiscal
                  </label>
                  <select
                    id="cit-cfdi-reg"
                    className="civic-panel min-h-[42px] rounded-xl px-2.5 text-xs"
                    value={regimen}
                    onChange={(e) => {
                      const next = e.target.value;
                      setRegimen(next);
                      const ok = usos.find(
                        (u) => u.code === uso && u.allowedRegimes.includes(next),
                      );
                      if (!ok) {
                        const fb = usos.find((u) => u.allowedRegimes.includes(next));
                        if (fb) setUso(fb.code);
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
                <div className="flex flex-col gap-1">
                  <label htmlFor="cit-cfdi-uso" className="text-[11px] font-bold">
                    Uso del CFDI
                  </label>
                  <select
                    id="cit-cfdi-uso"
                    className="civic-panel min-h-[42px] rounded-xl px-2.5 text-xs"
                    value={uso}
                    onChange={(e) => setUso(e.target.value)}
                  >
                    {compatibleUsos.map((u) => (
                      <option key={u.code} value={u.code}>
                        {u.code} — {u.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !selectedTxId}
                className="min-h-[46px] cursor-pointer rounded-2xl border-0 text-xs font-extrabold text-white"
                style={{ backgroundColor: 'var(--accent-eden)' }}
              >
                {loading ? 'Generando timbre fiscal...' : 'Emitir factura CFDI 4.0'}
              </button>
            </form>

            {activeInvoice && (
              <div className="glass-nested flex flex-col gap-2.5 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 font-extrabold" style={{ color: 'var(--accent-eden)' }}>
                    <CheckCircle size={15} weight="fill" />
                    Factura timbrada · {activeInvoice.serie}-{activeInvoice.folio}
                  </span>
                  <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    {activeInvoice.uuidFiscal.slice(0, 13)}...
                  </span>
                </div>

                <div className="flex items-baseline justify-between">
                  <div>
                    <div className="font-display-hero text-[34px]" style={{ color: 'var(--accent-eden)' }}>
                      {formatMxn(activeInvoice.totalMinorMxn)}
                    </div>
                    <div className="font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Subtotal {formatMxn(activeInvoice.subtotalMinorMxn)} · IVA 16%{' '}
                      {formatMxn(activeInvoice.ivaMinorMxn)}
                    </div>
                  </div>
                </div>

                <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  <strong>{activeInvoice.receptorNombre}</strong> ({activeInvoice.receptorRfc}) ·{' '}
                  {activeInvoice.receptorRegimenLabel}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        `CFDI40_${activeInvoice.uuidFiscal}.xml`,
                        activeInvoice.xmlContent,
                        'application/xml;charset=utf-8',
                      )
                    }
                    className="flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border-0 text-xs font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent-eden)' }}
                  >
                    <FileCode size={16} />
                    Descargar XML
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        `Resumen_CFDI40_${activeInvoice.uuidFiscal}.txt`,
                        `CFDI 4.0 ${activeInvoice.serie}-${activeInvoice.folio}\nUUID: ${activeInvoice.uuidFiscal}\nReceptor: ${activeInvoice.receptorNombre} (${activeInvoice.receptorRfc})\nSubtotal: ${formatMxn(activeInvoice.subtotalMinorMxn)}\nIVA 16%: ${formatMxn(activeInvoice.ivaMinorMxn)}\nTotal: ${formatMxn(activeInvoice.totalMinorMxn)} MXN\n`,
                        'text/plain;charset=utf-8',
                      )
                    }
                    className="civic-panel flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
                  >
                    <DownloadSimple size={16} />
                    Resumen Fiscal
                  </button>
                </div>

                {invoices.length > 1 && (
                  <div className="mt-1 flex flex-col gap-1 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
                    {invoices.slice(0, 3).map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => setActiveInvoice(inv)}
                        className="flex cursor-pointer items-center justify-between border-0 bg-transparent p-1 text-left text-[11px]"
                        style={{ color: 'var(--ink-secondary)' }}
                      >
                        <span className="font-mono-tabular">{inv.uuidFiscal.slice(0, 12)}</span>
                        <span className="font-mono-tabular font-bold">
                          {formatMxn(inv.totalMinorMxn)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
