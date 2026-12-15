import configReference from './reference-config.json';
import cliReference from './reference-cli.json';

export type ReferenceKind = 'config' | 'cli';

export interface DocSection {
  title: string;
  url: string;
  text: string;
}

export interface FieldReference {
  type: string;
  deprecated: boolean;
  description: string;
  enum: unknown[];
  default: unknown;
  examples: unknown[];
  section: string | null;
}

export interface ReferenceData {
  sections: Record<string, DocSection>;
  fields: Record<string, FieldReference>;
}

const references: Record<ReferenceKind, ReferenceData> = {
  config: configReference as ReferenceData,
  cli: cliReference as ReferenceData,
};

export function getFieldReference(
  kind: ReferenceKind,
  path: string,
): FieldReference | undefined {
  const reference = references[kind];
  if (!reference || !path) return undefined;

  const segments = path.split('.');
  for (let length = segments.length; length >= 1; length -= 1) {
    const exact = segments.slice(0, length).join('.');
    if (reference.fields[exact]) return reference.fields[exact];

    const wildcard = [...segments.slice(0, length - 1), '*'].join('.');
    if (reference.fields[wildcard]) return reference.fields[wildcard];
  }

  return undefined;
}

export function getFieldSection(
  kind: ReferenceKind,
  anchor: string | null | undefined,
): DocSection | undefined {
  if (!anchor) return undefined;
  return references[kind]?.sections[anchor];
}
