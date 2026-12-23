// compile the shaders of the first view together, before anything is drawn.
//
// a shader that three.js first meets while it draws stops the page until that one is
// ready, then the next one does the same. the city has about eighty of them, which is
// many seconds on a first visit. started together they compile side by side, and the
// loading screen stays alive meanwhile.
export function shaderWarmup(renderer, signal) {
  let state;
  return {
    // true when the view can be drawn. until then changed() reports the end of the
    // wait. hidden() lists the objects that are not on show yet but will be soon.
    ready(scene, camera, changed, hidden) {
      if (state) return state === "ready";
      state = "compiling";
      const soon = hidden();
      // the renderer would also compile everything else that is hidden. it reads the
      // lights from the scene, so this subset must not count them a second time.
      const shown = {
        traverse(visit) {
          scene.traverseVisible(visit);
          for (const object of soon) object.traverse(visit);
        },
        traverseVisible() {},
      };
      renderer.compile(shown, camera, scene);
      const poll = () => {
        if (signal.aborted) return;
        if (renderer.info.programs.every((program) => program.isReady())) {
          state = "ready";
          changed();
        } else setTimeout(poll, 10);
      };
      poll();
      return false;
    },
  };
}
