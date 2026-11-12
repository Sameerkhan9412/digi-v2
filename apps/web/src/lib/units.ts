/** Common trade units for quantity pickers (free text is still accepted by the API). */
export const UNITS = [
  'Piece',
  'Kg',
  'Tonne',
  'Metre',
  'Litre',
  'Box',
  'Set',
  'Pair',
  'Sq ft',
  'Bag',
  'Carton',
  'Unit',
];

export const unitOptions = (current?: string | null) => {
  const units = current && !UNITS.includes(current) ? [current, ...UNITS] : UNITS;
  return units.map((unit) => ({ value: unit, label: unit }));
};
