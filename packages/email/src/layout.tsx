/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The pragmas keep JSX right when a consumer's tooling compiles these files with its own
// settings (the worker's tsx in dev), on every .tsx file in this package.
import { m } from '@gront-lys/i18n/messages'
import type { ReactNode } from 'react'
import {
  Body,
  Button,
  Container,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  pixelBasedPreset,
  Section,
  Tailwind,
  Text,
} from 'react-email'
import { emailColors } from './colors.generated.ts'
import { hasLogo, logoUrl } from './logo.ts'

const locale = { locale: 'nb' } as const

// Every email's frame (spec 0009, AC-2): the preview line, the header, the body text, one
// button, the same link written out in full below it, and the footer. One light design.
export function Layout(props: {
  readonly appUrl: string
  readonly preview: string
  readonly paragraphs: readonly string[]
  readonly button: string
  readonly link: string
  // A line under the link, such as how long it works.
  readonly note?: string
  readonly footer: string
  readonly children?: ReactNode
}) {
  return (
    <Html lang="nb">
      <Tailwind
        config={{
          presets: [pixelBasedPreset],
          theme: {
            extend: {
              colors: emailColors,
              // Mail apps know no web fonts or `ui-sans-serif`; these are on every system.
              fontFamily: {
                sans: [
                  '-apple-system',
                  'Segoe UI',
                  'Helvetica',
                  'Arial',
                  'sans-serif',
                ],
              },
            },
          },
        }}
      >
        <Head>
          {/* One light design: mail apps that honour this leave it light in dark mode instead of
              recolouring it (issue 164). */}
          <meta name="color-scheme" content="light only" />
          <meta name="supported-color-schemes" content="light" />
        </Head>
        <Body lang="nb" className="m-0 bg-page py-6 font-sans">
          <Preview>{props.preview}</Preview>
          <Container className="mx-auto max-w-[560px] bg-card px-8 py-8">
            <Section className="pb-4">
              {hasLogo ? (
                <Img
                  src={logoUrl(props.appUrl)}
                  width="120"
                  height="32"
                  alt={m.app_name({}, locale)}
                />
              ) : (
                <Text className="m-0 font-bold text-[20px] text-wordmark leading-[28px]">
                  {m.app_name({}, locale)}
                </Text>
              )}
            </Section>
            {props.paragraphs.map((paragraph) => (
              <Text
                key={paragraph}
                className="my-4 text-[16px] text-text leading-[24px]"
              >
                {paragraph}
              </Text>
            ))}
            <Section className="py-4">
              <Button
                href={props.link}
                className="box-border rounded-[6px] bg-button px-5 py-3 font-semibold text-[16px] text-buttonText no-underline"
              >
                {props.button}
              </Button>
            </Section>
            <Text className="mt-4 mb-1 text-[14px] text-muted leading-[20px]">
              {m.email_link_hint({}, locale)}
            </Text>
            <Text className="mt-0 mb-4 break-all text-[14px] leading-[20px]">
              <Link href={props.link} className="text-link underline">
                {props.link}
              </Link>
            </Text>
            {props.note ? (
              <Text className="my-4 text-[16px] text-text leading-[24px]">
                {props.note}
              </Text>
            ) : null}
            {/* Hr's own `border-top` would win over a border colour class. */}
            <Hr
              className="my-6"
              style={{ borderTop: `1px solid ${emailColors.rule}` }}
            />
            <Text className="m-0 text-[14px] text-muted leading-[20px]">
              {props.footer}
            </Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  )
}

// A message's blank lines split it into paragraphs.
export function paragraphsOf(text: string): readonly string[] {
  return text.split(/\n{2,}/).map((p) => p.trim())
}
