export const AREAS = [
  { id: 'exterior', label: 'Exterior' },
  { id: 'entry', label: 'Entry' },
  { id: 'living', label: 'Living' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'bathroom', label: 'Bathroom' },
  { id: 'laundry', label: 'Laundry' },
  { id: 'outdoor', label: 'Outdoor' },
  { id: 'other', label: 'Other' },
] as const

export type AreaId = (typeof AREAS)[number]['id']

const AREA_IDS = new Set<string>(AREAS.map((area) => area.id))

export function isAreaId(value: unknown): value is AreaId {
  return typeof value === 'string' && AREA_IDS.has(value)
}

export function areaLabel(id: AreaId) {
  return AREAS.find((area) => area.id === id)?.label ?? 'Other'
}
