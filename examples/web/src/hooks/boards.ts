import { useState } from "react"
import {
  closestCenter,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DndContextProps,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core"

import type { BoardCard, BoardColumn } from "@/service"

export interface CardPlace {
  cardId: string
  columnId: string
  index: number
}

/** The columns as they are while a card is moved */
function withMoved(columns: BoardColumn[], place: CardPlace): BoardColumn[] {
  let moved: BoardCard | undefined
  const rest: BoardColumn[] = []
  for (const column of columns) {
    const cards = column.cards.filter((card) => {
      if (card.id !== place.cardId) return true
      moved = card
      return false
    })
    rest.push({ ...column, cards })
  }
  const target = rest.find(({ id }) => id === place.columnId)
  if (moved && target) target.cards.splice(place.index, 0, moved)
  return rest
}

function placeOf(
  columns: BoardColumn[],
  cardId: string
): CardPlace | undefined {
  for (const { id: columnId, cards } of columns) {
    const index = cards.findIndex(({ id }) => id === cardId)
    if (index !== -1) return { cardId, columnId, index }
  }
  return undefined
}

/** The column under the pointer first, then the closest card in it */
const findTarget: CollisionDetection = (args) => {
  const all = args.droppableContainers
  const columns = all.filter(({ data }) => data.current?.isColumn)
  const inColumns = { ...args, droppableContainers: columns }
  const [column] = [...pointerWithin(inColumns), ...closestCenter(inColumns)]
  if (!column) return []
  const cards = all.filter(({ data }) => data.current?.columnId === column.id)
  const found = closestCenter({ ...args, droppableContainers: cards })
  return found.length > 0 ? found : [column]
}

// MARK: useCardMoves

/**
 * Moves cards with the pointer and the keyboard. The columns it returns have
 * the card in its new place already while `save` writes that
 */
export function useCardMoves(
  stored: BoardColumn[],
  save: (place: CardPlace) => Promise<void>
) {
  const [place, setPlace] = useState<CardPlace>()
  const [isDragging, setIsDragging] = useState(false)
  const columns = place ? withMoved(stored, place) : stored

  const move = async (place: CardPlace) => {
    setPlace(place)
    await save(place)
    // Another card may be on its way already
    setPlace((current) => (current === place ? undefined : current))
  }

  /** An arrow key: up and down, or to another column */
  const step = (cardId: string, key: string) => {
    const from = placeOf(columns, cardId)
    if (!from) return
    const at = columns.findIndex(({ id }) => id === from.columnId)
    let { index } = from
    let to = columns[at]
    if (key === "ArrowUp") index--
    if (key === "ArrowDown") index++
    if (key === "ArrowLeft") to = columns[at - 1]
    if (key === "ArrowRight") to = columns[at + 1]
    if (!to || index < 0) return
    move({ cardId, columnId: to.id, index: Math.min(index, to.cards.length) })
  }

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Held for a moment, or the board could not be scrolled
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    })
  )

  const onDragStart = ({ active }: DragStartEvent) => {
    setIsDragging(true)
    setPlace(placeOf(columns, active.id as string))
  }

  // Only another column: inside of one the cards make room themselves
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || !place) return
    const isColumn = over.data.current?.isColumn
    const columnId = isColumn ? over.id : over.data.current?.columnId
    if (!columnId || columnId === place.columnId) return
    let index = 0
    if (!isColumn) {
      const target = columns.find(({ id }) => id === columnId)!
      index = target.cards.findIndex(({ id }) => id === over.id)
      const top = active.rect.current.translated?.top ?? 0
      if (top > over.rect.top + over.rect.height / 2) index++
    }
    setPlace({ ...place, columnId: columnId as string, index })
  }

  const onDragEnd = ({ over }: DragEndEvent) => {
    setIsDragging(false)
    if (!place) return
    const target = over && placeOf(columns, over.id as string)
    if (target?.columnId === place.columnId) {
      move({ ...target, cardId: place.cardId })
    } else {
      move(place)
    }
  }

  const onDragCancel = () => {
    setIsDragging(false)
    setPlace(undefined)
  }

  const dndProps: DndContextProps = {
    sensors,
    collisionDetection: findTarget,
    onDragStart,
    onDragOver,
    onDragEnd,
    onDragCancel,
  }
  return {
    columns,
    draggedId: isDragging ? place?.cardId : undefined,
    step,
    dndProps,
  }
}
