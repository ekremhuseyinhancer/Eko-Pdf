// Layer order, as in Eko Studio: the list shows the top layer first and the PDF page last.
// In the arrays a later layer is drawn over an earlier one, on screen and in the saved file.

type Layer = { id: number; page: number }

/** Moves `id` just above (drawn over) or below `target`, on the same page. */
export function moveLayer<T extends Layer>(list: T[], id: number, target: number, where: 'above' | 'below'): T[] {
  const moving = list.find(item => item.id === id)
  if (!moving || id === target) return list
  const rest = list.filter(item => item.id !== id)
  const index = rest.findIndex(item => item.id === target)
  if (index < 0 || rest[index].page !== moving.page) return list
  rest.splice(where === 'above' ? index + 1 : index, 0, moving)
  return rest
}

/** One step up (over the next layer of the page) or down. Null when it is already at that end. */
export function stepLayer<T extends Layer>(list: T[], id: number, up: boolean): T[] | null {
  const moving = list.find(item => item.id === id)
  if (!moving) return null
  const page = list.filter(item => item.page === moving.page)
  const neighbour = page[page.indexOf(moving) + (up ? 1 : -1)]
  return neighbour ? moveLayer(list, id, neighbour.id, up ? 'above' : 'below') : null
}

/** Where a dragged row lands: upper half of a row = above it. */
export function dropSide(event: DragEvent): 'above' | 'below' {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return event.clientY - rect.top < rect.height / 2 ? 'above' : 'below'
}
