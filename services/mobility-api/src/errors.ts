import { Readable } from 'node:stream';
import { gunzipSync } from 'node:zlib';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  code: string;
  instance?: string;
  errors?: Array<{ path: string; message: string }>;
  meta?: Record<string, unknown>;
}

export class ApiProblemError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly title: string;
  public readonly meta?: Record<string, unknown>;

  constructor(opts: {
    status: number;
    code: string;
    title: string;
    detail: string;
    meta?: Record<string, unknown>;
  }) {
    super(opts.detail);
    this.name = 'ApiProblemError';
    this.status = opts.status;
    this.code = opts.code;
    this.title = opts.title;
    this.meta = opts.meta;
  }
}

export function sendProblem(
  reply: FastifyReply,
  problem: ProblemDetails,
): FastifyReply {
  return reply
    .code(problem.status)
    .header('content-type', 'application/problem+json; charset=utf-8')
    .send(problem);
}

const MAX_COMPRESSED_BYTES = 5 * 1024 * 1024;
const MAX_DECOMPRESSED_BYTES = 15 * 1024 * 1024;

export function registerErrorAndCompressionHooks(fastify: FastifyInstance): void {
  fastify.addHook('preParsing', async (request: FastifyRequest, _reply, payload) => {
    const encoding = request.headers['content-encoding'];
    if (!encoding || encoding.toLowerCase().trim() !== 'gzip') {
      return payload;
    }

    const chunks: Buffer[] = [];
    let totalCompressed = 0;

    for await (const chunk of payload) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
      totalCompressed += buf.byteLength;
      if (totalCompressed > MAX_COMPRESSED_BYTES) {
        throw new ApiProblemError({
          status: 413,
          code: 'COMPRESSED_PAYLOAD_TOO_LARGE',
          title: 'Carga comprimida excede el límite permitido',
          detail: `El lote comprimido supera ${MAX_COMPRESSED_BYTES} bytes.`,
        });
      }
      chunks.push(buf);
    }

    const compressedBuffer = Buffer.concat(chunks);
    (request as FastifyRequest & { rawCompressedBytes?: number }).rawCompressedBytes =
      compressedBuffer.byteLength;

    let decompressed: Buffer;
    try {
      decompressed = gunzipSync(compressedBuffer, {
        maxOutputLength: MAX_DECOMPRESSED_BYTES,
      });
    } catch {
      throw new ApiProblemError({
        status: 400,
        code: 'INVALID_GZIP_PAYLOAD',
        title: 'Flujo gzip inválido o corrupto',
        detail: 'No fue posible descomprimir el cuerpo enviado con Content-Encoding: gzip.',
      });
    }

    delete request.headers['content-encoding'];
    request.headers['content-length'] = String(decompressed.byteLength);
    return Readable.from(decompressed);
  });

  fastify.setErrorHandler((error: unknown, request: FastifyRequest, reply: FastifyReply) => {
    if (error instanceof ApiProblemError) {
      return sendProblem(reply, {
        type: `https://movilidad.edomex.gob.mx/problems/${error.code.toLowerCase()}`,
        title: error.title,
        status: error.status,
        detail: error.message,
        code: error.code,
        instance: request.url,
        meta: error.meta,
      });
    }

    if (error instanceof ZodError) {
      return sendProblem(reply, {
        type: 'https://movilidad.edomex.gob.mx/problems/validation-error',
        title: 'Error de validación de contrato',
        status: 422,
        detail: 'Uno o más campos de la solicitud no cumplen el esquema requerido.',
        code: 'CONTRACT_VALIDATION_ERROR',
        instance: request.url,
        errors: error.issues.map((issue) => ({
          path: issue.path.join('.') || '(root)',
          message: issue.message,
        })),
      });
    }

    const fastifyErr = error as { statusCode?: number; code?: string; message?: string };
    if (typeof fastifyErr?.statusCode === 'number' && fastifyErr.statusCode < 500) {
      return sendProblem(reply, {
        type: 'https://movilidad.edomex.gob.mx/problems/http-request-error',
        title: 'Solicitud inválida',
        status: fastifyErr.statusCode,
        detail: fastifyErr.message ?? 'La solicitud no pudo ser procesada.',
        code: fastifyErr.code ?? 'BAD_REQUEST',
        instance: request.url,
      });
    }

    request.log.error(error);
    return sendProblem(reply, {
      type: 'https://movilidad.edomex.gob.mx/problems/internal-error',
      title: 'Error interno del servicio de movilidad',
      status: 500,
      detail: 'Ocurrió una condición inesperada al procesar la operación.',
      code: 'INTERNAL_SERVER_ERROR',
      instance: request.url,
    });
  });

  fastify.setNotFoundHandler((request: FastifyRequest, reply: FastifyReply) => {
    return sendProblem(reply, {
      type: 'https://movilidad.edomex.gob.mx/problems/resource-not-found',
      title: 'Recurso o ruta no encontrada',
      status: 404,
      detail: `No existe el endpoint ${request.method} ${request.url}.`,
      code: 'ENDPOINT_NOT_FOUND',
      instance: request.url,
    });
  });
}
