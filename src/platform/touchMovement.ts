const deadZone = 0.14;

export function readTouchMovement(offsetX: number, offsetY: number, radius: number) {
  const distance = Math.hypot(offsetX, offsetY);
  if (distance <= radius * deadZone) {
    return { x: 0, z: 0, thumbX: offsetX, thumbY: offsetY };
  }

  const directionX = offsetX / distance;
  const directionY = offsetY / distance;
  const travel = Math.min(distance, radius);
  const strength = (travel / radius - deadZone) / (1 - deadZone);

  return {
    x: directionX * strength,
    z: directionY * strength,
    thumbX: directionX * travel,
    thumbY: directionY * travel,
  };
}
