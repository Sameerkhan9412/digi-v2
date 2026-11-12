import { applyDecorators, type Type } from '@nestjs/common';
import { pageMetaSchema } from '@digimart/shared';
import {
  ApiBody,
  ApiExtraModels,
  ApiOkResponse,
  ApiQuery,
  type ApiQueryOptions,
  ApiResponse,
  getSchemaPath,
  type OpenAPIObject,
} from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Zod is the single source of truth for request and response shapes (ADR-0007).
 * Schemas registered here become `components.schemas` in the OpenAPI document, so the
 * generated TypeScript and Kotlin clients get exactly the types the API validates.
 */
type SchemaIo = 'input' | 'output';

interface RegisteredSchema {
  schema: z.ZodType;
  io: SchemaIo;
}

const registry = new Map<string, RegisteredSchema>();

function register(name: string, schema: z.ZodType, io: SchemaIo): string {
  const existing = registry.get(name);
  if (existing && (existing.schema !== schema || existing.io !== io)) {
    throw new Error(`OpenAPI schema name "${name}" is registered twice with different schemas`);
  }
  registry.set(name, { schema, io });
  return `#/components/schemas/${name}`;
}

type JsonSchema = Record<string, unknown>;
type SchemaObject = NonNullable<Extract<ApiQueryOptions, { schema?: unknown }>['schema']>;

export function toOpenApiSchema(schema: z.ZodType, io: SchemaIo): JsonSchema {
  const json = z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io,
    unrepresentable: 'any',
    reused: 'inline',
  }) as JsonSchema;
  delete json.$schema;
  return json;
}

/** Copies every registered Zod schema into the document's components. */
export function applyZodSchemas(document: OpenAPIObject): OpenAPIObject {
  document.components ??= {};
  document.components.schemas ??= {};
  const names = [...registry.keys()].sort();
  for (const name of names) {
    const entry = registry.get(name);
    if (entry) {
      document.components.schemas[name] = toOpenApiSchema(entry.schema, entry.io);
    }
  }
  return document;
}

/** Documents a JSON request body validated by `ZodValidationPipe`. */
export function ApiZodBody(name: string, schema: z.ZodType, description?: string) {
  return ApiBody({ description, schema: { $ref: register(name, schema, 'input') } });
}

/** Documents a 2xx `{ data: <schema>, meta: {} }` response. Accepts a Zod schema or a DTO class. */
export function ApiOkEnvelope(
  model: Type<unknown> | { name: string; schema: z.ZodType },
  options: { status?: number; description?: string; paginated?: boolean } = {},
) {
  const isClass = typeof model === 'function';
  const ref = isClass ? getSchemaPath(model) : register(model.name, model.schema, 'output');
  const envelope = {
    type: 'object' as const,
    required: ['data', 'meta'],
    properties: {
      data: { $ref: ref },
      meta: options.paginated
        ? { $ref: register('PageMeta', pageMetaSchema, 'output') }
        : { type: 'object' as const, additionalProperties: true },
    },
  };
  const status = options.status ?? 200;
  return applyDecorators(
    ...(isClass ? [ApiExtraModels(model)] : []),
    status === 200
      ? ApiOkResponse({ description: options.description, schema: envelope })
      : ApiResponse({ status, description: options.description, schema: envelope }),
  );
}

/** Documents every field of a query-string Zod object schema as an individual query parameter. */
export function ApiZodQuery(schema: z.ZodType) {
  const json = toOpenApiSchema(schema, 'input') as {
    properties?: Record<string, SchemaObject>;
    required?: string[];
  };
  const required = new Set(json.required ?? []);
  return applyDecorators(
    ...Object.entries(json.properties ?? {}).map(([name, property]) =>
      ApiQuery({ name, required: required.has(name), schema: property }),
    ),
  );
}
