/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The pragmas keep JSX right when a consumer's tooling compiles these files with its own
// settings (the worker's tsx in dev), on every .tsx file in this package.
import { m } from '@gront-lys/i18n/messages'
import type { ReactNode } from 'react'
import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Hr,
  Html,
  Link,
  Preview,
  pixelBasedPreset,
  Row,
  Section,
  Tailwind,
  Text,
} from 'react-email'
import { emailColors } from './colors.generated.ts'

const locale = { locale: 'nb' } as const

// Every email's frame (spec 0009, AC-2; spec 0032, AC-25): the preview line, a band in the app's
// header colour with the mark and "Grønt Lys", the body text on white, one button in the primary
// colour, the same link written out in full below it, and the footer. One light design.
export function Layout(props: {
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
              // Figtree where the reader has it (the app's font, never loaded from outside);
              // mail apps know no web fonts or `ui-sans-serif`, so the rest are on every system.
              fontFamily: {
                sans: [
                  'Figtree',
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
          <Container className="mx-auto max-w-[560px] bg-card">
            <Section
              className="bg-head px-8 py-4"
              // A border colour class loses to the band's own reset in some mail apps.
              style={{ borderBottom: `1px solid ${emailColors.headBorder}` }}
            >
              <Row>
                <Column className="w-[44px]">
                  <BrandMark />
                </Column>
                <Column>
                  <Text className="m-0 font-bold text-[18px] text-headText leading-[24px]">
                    {m.app_name({}, locale)}
                  </Text>
                </Column>
              </Row>
            </Section>
            <Section className="px-8 pt-4 pb-8">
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
            </Section>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  )
}

// The app's mark (spec 0032, AC-4) drawn in markup, so the email loads no image: a dark 32px tile
// with one lit green lens. Mail apps without rounded corners show a square tile and lens, still
// the mark. Decorative: the wordmark beside it carries the name.
function BrandMark() {
  return (
    <table
      role="presentation"
      aria-hidden="true"
      cellPadding={0}
      cellSpacing={0}
      className="h-[32px] w-[32px] rounded-[7px] bg-markTile"
    >
      <tbody>
        <tr>
          <td align="center" valign="middle" className="h-[32px] w-[32px]">
            <div className="mx-auto h-[12px] w-[12px] rounded-full bg-lens" />
          </td>
        </tr>
      </tbody>
    </table>
  )
}

// A message's blank lines split it into paragraphs.
export function paragraphsOf(text: string): readonly string[] {
  return text.split(/\n{2,}/).map((p) => p.trim())
}
