// the texts of the page that change while somebody plays. a new text makes a new text node, and then the browser checks
// all :has() rules of the page again. that took up to 2 ms of each picture. so the node stays, and only its words change.
function reword(element, text) {
  const words = element.firstChild;
  if (!text || words?.nodeType !== 3 || words !== element.lastChild) return false;
  words.data = text;
  return true;
}

export function say(element, text) {
  if (element.textContent !== text && !reword(element, text)) element.textContent = text;
}

// exact writes the state of the simulation into elements of its own. they learn to keep their nodes, too.
export function steady(element) {
  const { get, set } = Object.getOwnPropertyDescriptor(Node.prototype, "textContent");
  return Object.defineProperty(element, "textContent", {
    configurable: true,
    get,
    set(text) {
      if (!reword(this, text)) set.call(this, text);
    },
  });
}
