// Emberhollow's ears: the keyboard and mouse, tracked as plain state the rest of the game
// reads. Keys are stored by code (KeyW, ArrowUp...), the mouse in canvas pixels, and a
// click is an event the game consumes once, so one press never places two walls.

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    mouse: { x: 640, y: 400, down: false, rightDown: false },
    clicked: false,
    rightClicked: false,
    pressed: new Set(),
  };
  const toCanvasPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  };
  window.addEventListener('keydown', (event) => {
    if (!input.keys.has(event.code)) input.pressed.add(event.code);
    input.keys.add(event.code);
    if (event.code.startsWith('Arrow')) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => input.keys.delete(event.code));
  window.addEventListener('blur', () => input.keys.clear());
  canvas.addEventListener('mousemove', (event) => {
    const point = toCanvasPoint(event);
    input.mouse.x = point.x;
    input.mouse.y = point.y;
  });
  canvas.addEventListener('mousedown', (event) => {
    const point = toCanvasPoint(event);
    input.mouse.x = point.x;
    input.mouse.y = point.y;
    if (event.button === 0) { input.mouse.down = true; input.clicked = true; }
    if (event.button === 2) { input.mouse.rightDown = true; input.rightClicked = true; }
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) input.mouse.down = false;
    if (event.button === 2) input.mouse.rightDown = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  return input;
}

/** The walk axis the keys ask for: -1..1 each way, diagonals not yet normalised. */
export function inputAxis(input) {
  const axis = { x: 0, y: 0 };
  if (input.keys.has('KeyA') || input.keys.has('ArrowLeft')) axis.x -= 1;
  if (input.keys.has('KeyD') || input.keys.has('ArrowRight')) axis.x += 1;
  if (input.keys.has('KeyW') || input.keys.has('ArrowUp')) axis.y -= 1;
  if (input.keys.has('KeyS') || input.keys.has('ArrowDown')) axis.y += 1;
  return axis;
}

/** Take the left click if one landed since the last frame; each click is spent once. */
export function consumeClick(input) {
  const was = input.clicked;
  input.clicked = false;
  return was;
}

/** Take the right click, the cancel gesture, if one landed since the last frame. */
export function consumeRightClick(input) {
  const was = input.rightClicked;
  input.rightClicked = false;
  return was;
}

/** Was this key struck this frame (not merely held)? */
export function consumePress(input, code) {
  const was = input.pressed.has(code);
  input.pressed.delete(code);
  return was;
}

/** End the frame: forget the strikes, keep the holds. */
export function endInputFrame(input) {
  input.pressed.clear();
}
