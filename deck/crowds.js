// send a crowd to the graphics card: the things that it draws, not all that it has room for.
export function sendCrowd(mesh) {
  mesh.visible = mesh.count > 0;
  if (!mesh.visible) return;
  for (const list of [mesh.instanceMatrix, mesh.instanceColor]) if (list) {
    list.clearUpdateRanges();
    list.addUpdateRange(0, mesh.count * list.itemSize);
    list.needsUpdate = true;
  }
}
