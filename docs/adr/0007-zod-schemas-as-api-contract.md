# ADR-0007: Zod schemas are the single source of the API contract

- **Status:** Accepted
- **Date:** 2026-11-09
- **Hat:** System architect + Software engineer

## Context

The brief requires Zod schemas in `packages/shared`, used by the API through a Zod validation pipe and by web forms. It also requires an OpenAPI spec generated from the code, with request and response schemas, from which the TypeScript and Kotlin clients are generated. Maintaining `@nestjs/swagger` DTO classes alongside the Zod schemas would mean two descriptions of every payload that can drift apart.

## Decision

- Request and response shapes are written **once**, as Zod schemas in `packages/shared/src/schemas` (e.g. `otpVerifySchema`, `authSessionSchema`, `meSchema`).
- **Validation:** controllers use `@Body(new ZodValidationPipe(schema))`. A failure returns 400 `VALIDATION_FAILED` with `details: [{ path, message, code }]`, one entry per invalid field, which web forms map straight onto their inputs.
- **Documentation:** `@ApiZodBody(name, schema)` and `@ApiOkEnvelope({ name, schema })` register each schema in a small registry (`apps/api/src/common/zod/zod-openapi.ts`). `buildOpenApiDocument` then converts the registry with Zod 4's built-in `z.toJSONSchema(..., { target: 'openapi-3.0' })` into `components.schemas`. Request bodies use the schema's input type (defaults optional); responses use its output type.
- **Envelope in the spec:** every 2xx response is documented as `{ data: $ref, meta: {} }`, so generated clients see the real wrapper.
- **Web forms** import the same schemas (`updateMeSchema`, `emailSchema`) for instant, identical client-side validation. The BFF route handlers re-validate before calling the API.
- Probes (`/health`, `/ready`) keep their small `@ApiProperty` DTO classes: they are infrastructure, not domain payloads.

No new dependency was added: Zod 4's own JSON Schema conversion is used instead of `nestjs-zod` or `zod-to-openapi`.

## Consequences

- Changing a schema in `packages/shared` changes validation, docs, the TypeScript client and the Kotlin client together. CI's OpenAPI drift check makes the change visible in the PR.
- Transform-heavy schemas (e.g. phone normalisation) document their _input_ shape, which is what clients send. Refinements such as "at least one field" are enforced but not expressible in OpenAPI. They are described in the operation's prose instead.
- Schema names in the registry must be unique; registering the same name with a different schema fails at startup.
