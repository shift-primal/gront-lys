import type { z } from 'zod'
import type { CasePersonRole, CaseStage, SectionKind } from './values.ts'

export type FieldRule = 'required' | 'optional' | 'absent'

export type StepDefinition<Step extends string> = {
  readonly stage: CaseStage
  readonly next: readonly Step[]
}

// Who may write a section. A slot for #5; nothing enforces it yet.
export type SectionWriter = 'owner' | CasePersonRole

export type SectionDefinition = {
  readonly kind: SectionKind
  readonly schema: z.ZodType<Record<string, unknown>>
  readonly writers: readonly SectionWriter[]
}

export type CaseTypeDefinition<
  Step extends string = string,
  Section extends string = string,
> = {
  readonly key: string
  readonly prefix: string
  // Step keys are inferred from `steps` alone, so a typo elsewhere is a type error.
  readonly steps: { readonly [K in Step]: StepDefinition<NoInfer<Step>> }
  readonly initialStep: NoInfer<Step>
  readonly reopenStep: NoInfer<Step>
  // Moves the type wants explained.
  readonly reasonRequired: readonly {
    readonly from: NoInfer<Step>
    readonly to: NoInfer<Step>
  }[]
  readonly fields: {
    readonly severity: FieldRule
    readonly class: FieldRule
    readonly due: FieldRule
  }
  readonly personRoles: readonly CasePersonRole[]
  readonly defaultOwner: 'faglig_leder'
  readonly sections: Readonly<Record<Section, SectionDefinition>>
}

// Labels never live here: the UI reads Paraglide messages keyed by type, step and section.
export function defineCaseType<
  const Step extends string,
  const Section extends string,
>(def: CaseTypeDefinition<Step, Section>): CaseTypeDefinition<Step, Section> {
  return def
}
