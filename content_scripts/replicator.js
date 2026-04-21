/**
 * Turbo Replicator
 */
(() => {

  // Si ya existe el script, pasamos de ejecutarlo.
  if (globalThis.__TURBO_REPLICATOR) return

  const pointerEvents = [
    'click',
    'dblclick',
    'auxclick',
    'contextmenu',
    'pointercancel',
    'pointerover',
    'pointerout',
    'pointerenter',
    'pointerleave',
    'pointermove',
    'pointerdown',
    'pointerup'
  ]

  // Muchas librerías (especialmente las que pintan sobre <canvas>) escuchan
  // los eventos mouse* en vez de los pointer*. Hay que replicarlos también
  // para que cosas como el pan con el botón central funcionen.
  const mouseEvents = [
    'mousedown',
    'mousemove',
    'mouseup',
    'mouseover',
    'mouseout',
    'mouseenter',
    'mouseleave'
  ]

  const keyEvents = ['keyup', 'keydown', 'keypress']

  // Los tipos que, aunque entren por onPointer, en el receptor despacharemos
  // como MouseEvent en lugar de PointerEvent.
  const dispatchAsMouseEvent = new Set([
    ...mouseEvents,
    'contextmenu'
  ])

  const peerId = crypto.randomUUID()
  const peers = new Map()
  const peerCoordinates = new Map()

  const broadcastChannel = new BroadcastChannel('turbo-replicator')
  broadcastChannel.addEventListener('message', (e) => {
    const message = e.data
    if (message.id === peerId) return
    if (pointerEvents.includes(message.type) || mouseEvents.includes(message.type)) {

      if (!peerCoordinates.has(message.id)) {
        peerCoordinates.set(message.id, { x: message.payload.x, y: message.payload.y })
      }
      peerCoordinates.get(message.id).x = message.payload.x
      peerCoordinates.get(message.id).y = message.payload.y

      if (!peers.has(message.id)) {
        const peerElement = document.createElement('div')
        peerElement.style.position = 'fixed'
        peerElement.style.left = message.payload.x + 'px'
        peerElement.style.top = message.payload.y + 'px'
        peerElement.style.width = '16px'
        peerElement.style.height = '16px'
        // peerElement.style.backgroundColor = '#f00'
        peerElement.style.zIndex = 10000
        peerElement.style.pointerEvents = 'none'
        peerElement.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16px" height="16px" viewBox="0 0 24 24" fill="none"><path d="M22 10.2069L3 3L10.2069 22L13.4828 13.4828L22 10.2069Z" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
        document.body.appendChild(peerElement)
        peers.set(message.id, peerElement)
      } else {
        const peerElement = peers.get(message.id)
        peerElement.style.left = message.payload.x + 'px'
        peerElement.style.top = message.payload.y + 'px'
      }
      const element = document.elementFromPoint(message.payload.x, message.payload.y)
      const EventClass = dispatchAsMouseEvent.has(message.type) ? MouseEvent : PointerEvent
      if (!element) {
        console.warn(`Element with path "${message.path}" not found`)
        window.dispatchEvent(new EventClass(message.type, message.payload))
      } else {
        element.dispatchEvent(new EventClass(message.type, message.payload))
      }
    } else if (keyEvents.includes(message.type)) {
      const element = document.querySelector(message.path)
      if (!element) {
        console.warn(`Element with path "${message.path}" not found`)
        window.dispatchEvent(new KeyboardEvent(message.type, message.payload)) 
      } else {
        element.dispatchEvent(new KeyboardEvent(message.type, message.payload)) 
      }
    } else if (message.type === 'wheel') {

      const { clientX, clientY } = message.payload
      let target = (clientX != null && clientY != null)
        ? document.elementFromPoint(clientX, clientY)
        : null
      if (!target && message.path) {
        target = document.querySelector(message.path)
      }

      // Ctrl+wheel
      if (message.payload.ctrlKey) {
        ;(target || document.scrollingElement).dispatchEvent(
          new WheelEvent(message.type, message.payload)
        )
        return
      }

      const scrollable = getScrollableElement(target) || document.scrollingElement
      const { deltaX = 0, deltaY = 0, deltaMode = 0 } = message.payload
      let dx = deltaX
      let dy = deltaY
      if (deltaMode === 1) {
        // DOM_DELTA_LINE: aproximamos una línea a 16px (mismo criterio que la mayoría de navegadores).
        dx *= 16
        dy *= 16
      } else if (deltaMode === 2) {
        // DOM_DELTA_PAGE: una página = tamaño del viewport del scrollable.
        dx *= scrollable.clientWidth
        dy *= scrollable.clientHeight
      }
      scrollable.scrollBy({ left: dx, top: dy })
      ;(target || scrollable).dispatchEvent(new WheelEvent(message.type, message.payload))
    } else if (message.type === 'scroll') {
      if (message.path) {
        const element = document.querySelector(message.path)
        if (element) {
          element.scrollLeft = message.payload.scrollLeft
          element.scrollTop = message.payload.scrollTop
          return
        }
        console.warn(`Element with path "${message.path}" not found`)
      }
      window.scrollTo(message.payload.scrollLeft, message.payload.scrollTop)
    } else if (message.type === 'popstate') {
      history.back()
    } else if (message.type === 'hashchange') {
      console.log(message.payload)
      // location.hash 
    }
  })

  broadcastChannel.addEventListener('messageerror', (e) => {
    console.error(e)
  })

  function getScrollableElement(element) {
    let current = element
    while (current !== document.documentElement) {
      if ('scrollTop' in current && 'scrollLeft' in current) {
        if (current.scrollHeight > current.clientHeight ||
            current.scrollWidth > current.clientWidth) {
          return current
        }
      }
      current = current.parentElement
    }
    return null 
  }

  function isValidId(id) {
    return !id.includes('/')
  }

  function getQueryPath(element) {
    if (element.id) return '#' + element.id
    let current = element
    const parts = []
    while (current !== document.documentElement) {
      if (parts.length === 0 && current.id) {
        return '#' + current.id
      }
      const tagName = current.tagName.toLowerCase() 
      let part = tagName
      if (current.id && isValidId(current.id)) {
        part += '#' + current.id
      } else if (tagName !== 'body') {
        if (current.previousElementSibling) {
          let index = 1
          let indexElement = current.previousElementSibling
          while (indexElement) {
            indexElement = indexElement.previousElementSibling
            index++
          }
          part += `:nth-child(${index})`        
        }
      }
      parts.unshift(part)
      current = current.parentElement
    }
    return parts.join(' > ')
  }

  function onPointer(e) {
    if (!e.isTrusted) return
    const path = getQueryPath(e.target)
    const payload = {
      bubbles: true,
      cancelable: true,

      detail: e.detail,

      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,

      button: e.button,
      buttons: e.buttons,

      layerX: e.layerX,
      layerY: e.layerY,
      clientX: e.clientX,
      clientY: e.clientY,
      movementX: e.movementX,
      movementY: e.movementY,
      offsetX: e.offsetX,
      offsetY: e.offsetY,
      pageX: e.pageX,
      pageY: e.pageY,
      screenX: e.screenX,
      screenY: e.screenY,
      x: e.x,
      y: e.y
    }

    // Campos propios de PointerEvent. Solo aparecen si el evento original era
    // un PointerEvent; para los mouse* quedan fuera para que el receptor
    // pueda reconstruir un MouseEvent "limpio".
    if (e instanceof PointerEvent) {
      payload.pointerId = e.pointerId
      payload.pointerType = e.pointerType || 'mouse'
      payload.isPrimary = e.isPrimary
      payload.pressure = e.pressure
      payload.tangentialPressure = e.tangentialPressure
      payload.tiltX = e.tiltX
      payload.tiltY = e.tiltY
      payload.twist = e.twist
      payload.width = e.width
      payload.height = e.height
    }

    broadcastChannel.postMessage({
      id: peerId,
      type: e.type,
      path: path,
      payload
    })
  }

  function onWheel(e) {
    if (!e.isTrusted) return
    const path = getQueryPath(e.target)
    broadcastChannel.postMessage({
      id: peerId,
      type: e.type,
      path: path,
      payload: {
        bubbles: true,
        cancelable: true,

        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        metaKey: e.metaKey,

        button: e.button,
        buttons: e.buttons,

        clientX: e.clientX,
        clientY: e.clientY,
        layerX: e.layerX,
        layerY: e.layerY,
        offsetX: e.offsetX,
        offsetY: e.offsetY,
        pageX: e.pageX,
        pageY: e.pageY,
        screenX: e.screenX,
        screenY: e.screenY,
        x: e.x,
        y: e.y,

        deltaX: e.deltaX,
        deltaY: e.deltaY,
        deltaZ: e.deltaZ,

        deltaMode: e.deltaMode
      }
    })
  }

  function onKey(e) {
    if (!e.isTrusted) return 
    const path = getQueryPath(e.target)
    broadcastChannel.postMessage({
      id: peerId,
      type: e.type,
      path: path,
      payload: {
        bubbles: true,
        cancelable: true,

        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        metaKey: e.metaKey,

        key: e.key,
        code: e.code,
        repeat: e.repeat,
        location: e.location,

        isComposing: e.isComposing,

        which: e.which,
        keyCode: e.keyCode,
        charCode: e.charCode,
      }
    })
  }

  function onPopState(e) {
    if (!e.isTrusted) return
    broadcastChannel.postMessage({
      id: peerId,
      type: e.type,
      payload: {
        location: document.location.toString(),
        state: e.state
      }
    })
  }

  function onHashChange(e) {
    if (!e.isTrusted) return
    broadcastChannel.postMessage({
      id: peerId,
      type: e.type,
      payload: {
        newURL: e.newURL,
        oldURL: e.oldURL
      }
    })
  }

  function onScroll(e) {
    if (!e.isTrusted) return
    // Los scrolls de elementos internos no burbujean hasta window, por eso escuchamos
    // este handler en fase de captura. Distinguimos entre scroll del documento y de un elemento.
    const isDocumentScroll = e.target === document || e.target === document.documentElement
    const target = isDocumentScroll ? document.scrollingElement : e.target
    broadcastChannel.postMessage({
      id: peerId,
      type: e.type,
      path: isDocumentScroll ? null : getQueryPath(target),
      payload: {
        scrollLeft: isDocumentScroll ? window.scrollX : target.scrollLeft,
        scrollTop: isDocumentScroll ? window.scrollY : target.scrollTop,
      }
    })
  }

  // Registramos todo en fase de captura: así recibimos los eventos antes de
  // que cualquier listener del sitio haga stopPropagation.
  window.addEventListener('popstate', onPopState, true)
  window.addEventListener('hashchange', onHashChange, true)
  window.addEventListener('wheel', onWheel, true)
  window.addEventListener('scroll', onScroll, true)

  for (const pointerEvent of pointerEvents) {
    window.addEventListener(pointerEvent, onPointer, true)
  }

  for (const mouseEvent of mouseEvents) {
    window.addEventListener(mouseEvent, onPointer, true)
  }

  for (const keyEvent of keyEvents) {
    window.addEventListener(keyEvent, onKey, true)
  }

  const replicating = document.createElement('div')
  replicating.style.font = '8px monospace'
  replicating.style.opacity = 0.25
  replicating.style.position = 'fixed'
  replicating.style.top = '8px'
  replicating.style.left = '8px'
  replicating.style.padding = '8px'
  replicating.style.backgroundColor = '#000'
  replicating.textContent = 'Replicating...'
  document.body.appendChild(replicating)

  globalThis.__TURBO_REPLICATOR = Symbol.for('turbo-replicator')

})()
