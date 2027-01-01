import { DRAG_THRESHOLD_PX } from '@/constants/button'

interface Drag {
  id: number
  x: number
  y: number
  rotating: boolean
}

/**
 * モデルから始めたドラッグを捕捉し、途中でモデルを外れても回転を継続する。
 * 押下用ボタンの上から始めた場合は、早押しと区別できる距離を動くまで回転しない。
 * それまでポインターを捕捉しないので、ボタンのclickは通常どおり発生する
 */
export function bindRotation(
  surface: HTMLElement,
  rotate: (dx: number, dy: number) => void,
  canStart: (clientX: number, clientY: number) => boolean,
) {
  let drag: Drag | null = null
  const events = new AbortController()
  const clear = () => {
    if (drag && surface.hasPointerCapture(drag.id)) surface.releasePointerCapture(drag.id)
    drag = null
  }
  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isPrimary || event.button !== 0 || !canStart(event.clientX, event.clientY)) return
      const onButton = event.target instanceof Element && !!event.target.closest('button')
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rotating: !onButton }
      if (drag.rotating) surface.setPointerCapture(event.pointerId)
    },
    { signal: events.signal },
  )
  surface.addEventListener(
    'pointermove',
    (event) => {
      if (!drag || drag.id !== event.pointerId) return
      // 捕捉前に領域の外で離された場合は、pointerupが届かない
      if (event.buttons === 0) {
        clear()
        return
      }
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      if (drag.rotating) {
        rotate(dx, dy)
      } else {
        if (Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX) return
        surface.setPointerCapture(event.pointerId)
      }
      // 切り替えた瞬間に姿勢が飛ばないよう、回転量は切り替えた位置から数える
      drag = { ...drag, x: event.clientX, y: event.clientY, rotating: true }
    },
    { signal: events.signal },
  )
  for (const type of ['pointerup', 'pointercancel']) {
    surface.addEventListener(type, clear, { signal: events.signal })
  }
  surface.addEventListener(
    'lostpointercapture',
    (event) => {
      // タッチではボタンからsurfaceへ捕捉を移す時にも、ボタンの分が届く
      if (event.target === surface) clear()
    },
    { signal: events.signal },
  )
  return {
    clear,
    dispose() {
      clear()
      events.abort()
    },
  }
}
