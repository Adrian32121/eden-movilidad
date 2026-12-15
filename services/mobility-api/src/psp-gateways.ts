import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { ApiProblemError } from './errors.ts';

export const STRIPE_API_VERSION = '2026-11-18.endive';
export const STRIPE_INTEGRATION_IDENTIFIER = 'eden_movilidad_mxn_kqwrtzpl';
export const WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS = 300;

export type PspProviderName = 'stripe' | 'conekta';

export interface CreateCheckoutOrderParams {
  provider: PspProviderName;
  purpose: 'WALLET_TOPUP' | 'SAAS_LICENSE_SUBSCRIPTION';
  amountMinorMxn: number;
  idempotencyKey: string;
  walletId?: string;
  organizationId?: string;
  planCode?: string;
  customerEmail?: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutOrderSessionResult {
  provider: PspProviderName;
  executionMode: 'LIVE_API' | 'SANDBOX_LOCAL';
  sessionId: string;
  checkoutUrl: string;
  amountMinorMxn: number;
  currency: 'MXN';
  apiVersion: string;
  idempotencyKey: string;
}

export interface VerifiedPspWebhookFulfillment {
  provider: PspProviderName;
  eventId: string;
  eventType: string;
  shouldFulfill: boolean;
  purpose: 'WALLET_TOPUP' | 'SAAS_LICENSE_SUBSCRIPTION' | 'IGNORED';
  amountMinorMxn: number;
  pspReference: string;
  walletId: string | null;
  organizationId: string | null;
  planCode: string | null;
}

export function assertNoRawCardPanOrCvv(payload: Record<string, unknown>): void {
  const forbiddenKeys = ['cardNumber', 'card_number', 'pan', 'cvv', 'cvc', 'security_code'];
  for (const key of forbiddenKeys) {
    const val = payload[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      throw new ApiProblemError({
        status: 422,
        code: 'RAW_CARD_DATA_PROHIBITED',
        title: 'Datos crudos de tarjeta rechazados (Invariante 4 PCI-DSS)',
        detail:
          'Está estrictamente prohibido transmitir números PAN o códigos CVV/CVC al backend de Eden Movilidad.',
      });
    }
  }

  for (const val of Object.values(payload)) {
    if (typeof val === 'string') {
      const stripped = val.replace(/[\s-]/g, '');
      if (/^\d{13,19}$/.test(stripped)) {
        throw new ApiProblemError({
          status: 422,
          code: 'RAW_CARD_DATA_PROHIBITED',
          title: 'PAN de tarjeta detectado y rechazado (Invariante 4 PCI-DSS)',
          detail:
            'Se detectó una secuencia numérica compatible con PAN de tarjeta; use exclusivamente Checkout Sessions o tokens PSP.',
        });
      }
    }
  }
}

/**
 * Instancia aislada de cliente Stripe (sin llaves globales mutables), fijada a API 2026-11-18.endive,
 * usando métodos de pago dinámicos (sin payment_method_types) e integration_identifier.
 */
export class StripeGatewayClient {
  private readonly secretKey: string | null;
  private readonly webhookSecret: string | null;
  private readonly fetchImpl: typeof fetch;

  constructor(opts?: {
    secretKey?: string | null;
    webhookSecret?: string | null;
    fetchImpl?: typeof fetch;
  }) {
    this.secretKey = opts?.secretKey ?? process.env.STRIPE_SECRET_KEY ?? null;
    this.webhookSecret = opts?.webhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET ?? null;
    this.fetchImpl = opts?.fetchImpl ?? fetch;
  }

  public get isLiveConfigured(): boolean {
    return Boolean(this.secretKey && this.secretKey.trim().length > 0);
  }

  public get hasWebhookSecret(): boolean {
    return Boolean(this.webhookSecret && this.webhookSecret.trim().length > 0);
  }

  public async createCheckoutSession(
    params: CreateCheckoutOrderParams,
  ): Promise<CheckoutOrderSessionResult> {
    if (!this.secretKey) {
      const sandboxId = `cs_sandbox_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
      return {
        provider: 'stripe',
        executionMode: 'SANDBOX_LOCAL',
        sessionId: sandboxId,
        checkoutUrl: `https://checkout.stripe.com/c/pay/${sandboxId}`,
        amountMinorMxn: params.amountMinorMxn,
        currency: 'MXN',
        apiVersion: STRIPE_API_VERSION,
        idempotencyKey: params.idempotencyKey,
      };
    }

    // Construimos form-urlencoded oficial de Stripe Checkout Sessions SIN payment_method_types
    // para habilitar Dynamic Payment Methods desde el Dashboard (tarjetas MXN, SPEI/link según elegibilidad).
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('success_url', params.successUrl);
    form.set('cancel_url', params.cancelUrl);
    form.set('integration_identifier', STRIPE_INTEGRATION_IDENTIFIER);
    form.set('line_items[0][quantity]', '1');
    form.set('line_items[0][price_data][currency]', 'mxn');
    form.set('line_items[0][price_data][unit_amount]', String(params.amountMinorMxn));
    form.set(
      'line_items[0][price_data][product_data][name]',
      params.purpose === 'WALLET_TOPUP'
        ? `Recarga Billetera Eden Movilidad (${params.walletId ?? 'ciudadano'})`
        : `Licencia Comercial Eden Movilidad (${params.planCode ?? 'SaaS'})`,
    );
    form.set('metadata[purpose]', params.purpose);
    form.set('metadata[idempotency_key]', params.idempotencyKey);
    if (params.walletId) form.set('metadata[wallet_id]', params.walletId);
    if (params.organizationId) form.set('metadata[organization_id]', params.organizationId);
    if (params.planCode) form.set('metadata[plan_code]', params.planCode);
    if (params.customerEmail) form.set('customer_email', params.customerEmail);

    const response = await this.fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Stripe-Version': STRIPE_API_VERSION,
        'Idempotency-Key': params.idempotencyKey,
      },
      body: form.toString(),
    });

    const data = (await response.json()) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };

    if (!response.ok || !data.id || !data.url) {
      throw new ApiProblemError({
        status: 502,
        code: 'STRIPE_UPSTREAM_ERROR',
        title: 'Error al crear sesión de pago en Stripe',
        detail: data.error?.message ?? `Respuesta inesperada HTTP ${response.status} desde Stripe.`,
      });
    }

    return {
      provider: 'stripe',
      executionMode: 'LIVE_API',
      sessionId: data.id,
      checkoutUrl: data.url,
      amountMinorMxn: params.amountMinorMxn,
      currency: 'MXN',
      apiVersion: STRIPE_API_VERSION,
      idempotencyKey: params.idempotencyKey,
    };
  }

  public verifyAndParseWebhook(
    rawBodyBuffer: Buffer,
    stripeSignatureHeader: string | undefined,
    nowUnixSec = Math.floor(Date.now() / 1000),
  ): VerifiedPspWebhookFulfillment {
    if (!this.webhookSecret) {
      throw new ApiProblemError({
        status: 503,
        code: 'STRIPE_WEBHOOK_SECRET_NOT_CONFIGURED',
        title: 'Secreto de webhook Stripe no configurado',
        detail: 'Configure STRIPE_WEBHOOK_SECRET para aceptar eventos firmados.',
      });
    }

    if (!stripeSignatureHeader) {
      throw new ApiProblemError({
        status: 400,
        code: 'MISSING_STRIPE_SIGNATURE',
        title: 'Cabecera Stripe-Signature ausente',
        detail: 'El webhook debe incluir firma criptográfica HMAC-SHA256.',
      });
    }

    const parts = stripeSignatureHeader.split(',').map((p) => p.trim());
    const tPart = parts.find((p) => p.startsWith('t='));
    const v1Parts = parts.filter((p) => p.startsWith('v1='));
    const timestampSec = tPart ? Number(tPart.slice(2)) : NaN;

    if (!Number.isFinite(timestampSec) || v1Parts.length === 0) {
      throw new ApiProblemError({
        status: 400,
        code: 'MALFORMED_STRIPE_SIGNATURE',
        title: 'Formato de firma Stripe inválido',
        detail: 'No se encontraron componentes t= y v1= válidos.',
      });
    }

    if (Math.abs(nowUnixSec - timestampSec) > WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS) {
      throw new ApiProblemError({
        status: 401,
        code: 'STRIPE_WEBHOOK_TIMESTAMP_OUT_OF_TOLERANCE',
        title: 'Firma de webhook fuera de ventana anti-replay',
        detail: 'La marca temporal del evento supera la tolerancia de 300 segundos.',
      });
    }

    const rawUtf8 = rawBodyBuffer.toString('utf8');
    const signedPayload = `${timestampSec}.${rawUtf8}`;
    const expectedHex = createHmac('sha256', this.webhookSecret)
      .update(signedPayload, 'utf8')
      .digest('hex');
    const expectedBuf = Buffer.from(expectedHex, 'utf8');

    const signatureValid = v1Parts.some((v1) => {
      const candidateHex = v1.slice(3);
      const candidateBuf = Buffer.from(candidateHex, 'utf8');
      return (
        candidateBuf.byteLength === expectedBuf.byteLength &&
        timingSafeEqual(candidateBuf, expectedBuf)
      );
    });

    if (!signatureValid) {
      throw new ApiProblemError({
        status: 401,
        code: 'INVALID_STRIPE_WEBHOOK_SIGNATURE',
        title: 'Firma HMAC-SHA256 de Stripe inválida',
        detail: 'La firma del payload no coincide con el secreto configurado.',
      });
    }

    const event = JSON.parse(rawUtf8) as {
      id: string;
      type: string;
      data?: {
        object?: {
          id?: string;
          amount_total?: number;
          payment_status?: string;
          metadata?: Record<string, string | undefined>;
        };
      };
    };

    const obj = event.data?.object;
    const metadata = obj?.metadata ?? {};

    // Regla crítica Stripe: cumplir tanto checkout.session.completed (si payment_status === 'paid')
    // como checkout.session.async_payment_succeeded (SPEI / métodos asíncronos).
    const isPaidCheckout =
      (event.type === 'checkout.session.completed' && obj?.payment_status === 'paid') ||
      event.type === 'checkout.session.async_payment_succeeded';

    if (!isPaidCheckout) {
      return {
        provider: 'stripe',
        eventId: event.id,
        eventType: event.type,
        shouldFulfill: false,
        purpose: 'IGNORED',
        amountMinorMxn: 0,
        pspReference: obj?.id ?? event.id,
        walletId: null,
        organizationId: null,
        planCode: null,
      };
    }

    const purpose =
      metadata.purpose === 'SAAS_LICENSE_SUBSCRIPTION'
        ? 'SAAS_LICENSE_SUBSCRIPTION'
        : 'WALLET_TOPUP';

    return {
      provider: 'stripe',
      eventId: event.id,
      eventType: event.type,
      shouldFulfill: true,
      purpose,
      amountMinorMxn: Number(obj?.amount_total ?? 0),
      pspReference: obj?.id ?? event.id,
      walletId: metadata.wallet_id ?? null,
      organizationId: metadata.organization_id ?? null,
      planCode: metadata.plan_code ?? null,
    };
  }
}

/**
 * Cliente certificado Conekta v2.2 (SPEI, Tarjetas MXN y Efectivo) con verificación HMAC-SHA256.
 */
export class ConektaGatewayClient {
  private readonly privateKey: string | null;
  private readonly webhookSecret: string | null;
  private readonly fetchImpl: typeof fetch;

  constructor(opts?: {
    privateKey?: string | null;
    webhookSecret?: string | null;
    fetchImpl?: typeof fetch;
  }) {
    this.privateKey = opts?.privateKey ?? process.env.CONEKTA_PRIVATE_KEY ?? null;
    this.webhookSecret = opts?.webhookSecret ?? process.env.CONEKTA_WEBHOOK_SECRET ?? null;
    this.fetchImpl = opts?.fetchImpl ?? fetch;
  }

  public get isLiveConfigured(): boolean {
    return Boolean(this.privateKey && this.privateKey.trim().length > 0);
  }

  public get hasWebhookSecret(): boolean {
    return Boolean(this.webhookSecret && this.webhookSecret.trim().length > 0);
  }

  public async createHostedCheckoutOrder(
    params: CreateCheckoutOrderParams,
  ): Promise<CheckoutOrderSessionResult> {
    if (!this.privateKey) {
      const ordId = `ord_sandbox_${randomUUID().replace(/-/g, '').slice(0, 18)}`;
      return {
        provider: 'conekta',
        executionMode: 'SANDBOX_LOCAL',
        sessionId: ordId,
        checkoutUrl: `https://pay.conekta.com/link/${ordId}`,
        amountMinorMxn: params.amountMinorMxn,
        currency: 'MXN',
        apiVersion: 'application/vnd.conekta-v2.2.0+json',
        idempotencyKey: params.idempotencyKey,
      };
    }

    const payload = {
      currency: 'MXN',
      customer_info: {
        name: params.walletId ?? params.organizationId ?? 'Usuario Eden Movilidad',
        email: params.customerEmail ?? 'pagos@edenmovilidad.mx',
        phone: '+525500000000',
      },
      line_items: [
        {
          name:
            params.purpose === 'WALLET_TOPUP'
              ? `Recarga Billetera Eden (${params.walletId ?? 'ciudadano'})`
              : `Suscripción SaaS Eden (${params.planCode ?? 'plan'})`,
          unit_price: params.amountMinorMxn,
          quantity: 1,
        },
      ],
      checkout: {
        type: 'HostedPayment',
        allowed_payment_methods: ['card', 'bank_transfer', 'cash'],
        success_url: params.successUrl,
        failure_url: params.cancelUrl,
      },
      metadata: {
        purpose: params.purpose,
        idempotency_key: params.idempotencyKey,
        wallet_id: params.walletId ?? '',
        organization_id: params.organizationId ?? '',
        plan_code: params.planCode ?? '',
      },
    };

    const res = await this.fetchImpl('https://api.conekta.io/orders', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.privateKey}`,
        Accept: 'application/vnd.conekta-v2.2.0+json',
        'Content-Type': 'application/json',
        'X-Conekta-Client-User-Agent': 'EdenMovilidad-API/1.0',
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json()) as {
      id?: string;
      checkout?: { url?: string };
      details?: Array<{ message?: string }>;
    };

    if (!res.ok || !data.id || !data.checkout?.url) {
      throw new ApiProblemError({
        status: 502,
        code: 'CONEKTA_UPSTREAM_ERROR',
        title: 'Error al crear orden en Conekta',
        detail: data.details?.[0]?.message ?? `Respuesta HTTP ${res.status} desde Conekta.`,
      });
    }

    return {
      provider: 'conekta',
      executionMode: 'LIVE_API',
      sessionId: data.id,
      checkoutUrl: data.checkout.url,
      amountMinorMxn: params.amountMinorMxn,
      currency: 'MXN',
      apiVersion: 'application/vnd.conekta-v2.2.0+json',
      idempotencyKey: params.idempotencyKey,
    };
  }

  public verifyAndParseWebhook(
    rawBodyBuffer: Buffer,
    signatureHeader: string | undefined,
  ): VerifiedPspWebhookFulfillment {
    if (!this.webhookSecret) {
      throw new ApiProblemError({
        status: 503,
        code: 'CONEKTA_WEBHOOK_SECRET_NOT_CONFIGURED',
        title: 'Secreto de webhook Conekta no configurado',
        detail: 'Configure CONEKTA_WEBHOOK_SECRET para verificar notificaciones entrantes.',
      });
    }

    if (!signatureHeader) {
      throw new ApiProblemError({
        status: 400,
        code: 'MISSING_CONEKTA_SIGNATURE',
        title: 'Cabecera x-conekta-signature ausente',
        detail: 'El webhook Conekta requiere firma HMAC-SHA256.',
      });
    }

    const expectedHex = createHmac('sha256', this.webhookSecret)
      .update(rawBodyBuffer)
      .digest('hex');
    const expectedBuf = Buffer.from(expectedHex, 'utf8');
    const candidateBuf = Buffer.from(signatureHeader.trim().replace(/^sha256=/i, ''), 'utf8');

    if (
      candidateBuf.byteLength !== expectedBuf.byteLength ||
      !timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      throw new ApiProblemError({
        status: 401,
        code: 'INVALID_CONEKTA_WEBHOOK_SIGNATURE',
        title: 'Firma HMAC-SHA256 de Conekta inválida',
        detail: 'La firma criptográfica del evento Conekta no es válida.',
      });
    }

    const event = JSON.parse(rawBodyBuffer.toString('utf8')) as {
      id: string;
      type: string;
      data?: {
        object?: {
          id?: string;
          amount?: number;
          payment_status?: string;
          metadata?: Record<string, string | undefined>;
        };
      };
    };

    const obj = event.data?.object;
    const metadata = obj?.metadata ?? {};
    const isPaid =
      event.type === 'order.paid' ||
      (event.type === 'charge.paid' && (obj?.payment_status ?? 'paid') === 'paid');

    if (!isPaid) {
      return {
        provider: 'conekta',
        eventId: event.id,
        eventType: event.type,
        shouldFulfill: false,
        purpose: 'IGNORED',
        amountMinorMxn: 0,
        pspReference: obj?.id ?? event.id,
        walletId: null,
        organizationId: null,
        planCode: null,
      };
    }

    const purpose =
      metadata.purpose === 'SAAS_LICENSE_SUBSCRIPTION'
        ? 'SAAS_LICENSE_SUBSCRIPTION'
        : 'WALLET_TOPUP';

    return {
      provider: 'conekta',
      eventId: event.id,
      eventType: event.type,
      shouldFulfill: true,
      purpose,
      amountMinorMxn: Number(obj?.amount ?? 0),
      pspReference: obj?.id ?? event.id,
      walletId: metadata.wallet_id || null,
      organizationId: metadata.organization_id || null,
      planCode: metadata.plan_code || null,
    };
  }
}
