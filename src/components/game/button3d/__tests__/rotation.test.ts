import { bindRotation } from '../rotation'
function pointer(type: string, values = {}) {
  const event = new Event(type)
  Object.assign(event, { isPrimary: true, button: 0, pointerId: 1, clientX: 0, clientY: 0 }, values)
  return event
}
it('回転は捕捉したポインターだけを追い、cancelと破棄で停止する', () => {
  const canvas = document.createElement('canvas')
  let captured = false
  canvas.setPointerCapture = vi.fn(() => {
    captured = true
  })
  canvas.hasPointerCapture = vi.fn(() => captured)
  canvas.releasePointerCapture = vi.fn(() => {
    captured = false
  })
  const rotate = vi.fn()
  const canStart = vi.fn(() => false)
  const binding = bindRotation(canvas, rotate, canStart)
  canvas.dispatchEvent(pointer('pointerdown'))
  canvas.dispatchEvent(pointer('pointermove', { clientX: 10 }))
  expect(canvas.setPointerCapture).not.toHaveBeenCalled()
  expect(rotate).not.toHaveBeenCalled()
  canStart.mockReturnValue(true)
  canvas.dispatchEvent(pointer('pointerdown', { isPrimary: false }))
  canvas.dispatchEvent(pointer('pointermove', { clientX: 10 }))
  expect(rotate).not.toHaveBeenCalled()
  canvas.dispatchEvent(pointer('pointerdown'))
  canStart.mockReturnValue(false)
  canvas.dispatchEvent(pointer('pointermove', { pointerId: 2, clientX: 20 }))
  canvas.dispatchEvent(pointer('pointermove', { clientX: 10, clientY: 5 }))
  expect(rotate).toHaveBeenCalledExactlyOnceWith(10, 5)
  canvas.dispatchEvent(pointer('pointercancel'))
  canvas.dispatchEvent(pointer('pointermove', { clientX: 20 }))
  expect(rotate).toHaveBeenCalledOnce()
  canStart.mockReturnValue(true)
  canvas.dispatchEvent(pointer('pointerdown'))
  binding.dispose()
  expect(captured).toBe(false)
  canvas.dispatchEvent(pointer('pointerdown'))
  canvas.dispatchEvent(pointer('pointermove'))
  expect(rotate).toHaveBeenCalledOnce()
})

it('押下用ボタンからは一定距離を超えた時だけ捕捉して回転し、早押しの操作を妨げない', () => {
  const surface = document.createElement('div')
  const button = document.createElement('button')
  surface.append(button)
  surface.setPointerCapture = vi.fn()
  surface.hasPointerCapture = vi.fn(() => false)
  const rotate = vi.fn()
  bindRotation(surface, rotate, () => true)
  function send(type: string, values = {}) {
    const event = new Event(type, { bubbles: true })
    Object.assign(event, {
      isPrimary: true,
      button: 0,
      buttons: 1,
      pointerId: 1,
      clientX: 0,
      clientY: 0,
      ...values,
    })
    button.dispatchEvent(event)
  }
  send('pointerdown')
  send('pointermove', { clientX: 8 })
  send('pointerup', { clientX: 8 })
  send('pointermove', { clientX: 30 })
  expect(surface.setPointerCapture).not.toHaveBeenCalled()

  send('pointerdown')
  send('pointermove', { clientX: 30, buttons: 0 }) // 領域外で離された後の移動
  send('pointermove', { clientX: 60 })
  expect(surface.setPointerCapture).not.toHaveBeenCalled()

  send('pointerdown')
  send('pointermove', { clientX: 9 })
  expect(surface.setPointerCapture).toHaveBeenCalledOnce()
  expect(rotate).not.toHaveBeenCalled()
  send('lostpointercapture') // タッチの暗黙の捕捉がボタンから外れる
  send('pointermove', { clientX: 14, clientY: 3 })
  expect(rotate).toHaveBeenCalledExactlyOnceWith(5, 3)
})
