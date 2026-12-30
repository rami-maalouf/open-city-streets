import { afterAll, beforeAll, expect, test } from "bun:test";
import { say, steady } from "../deck/words.js";

// as much of a page as a text needs: an element that counts how often its nodes are replaced.
class Element {
  nodes = [];
  replaced = 0;
  get firstChild() {
    return this.nodes[0] ?? null;
  }
  get lastChild() {
    return this.nodes.at(-1) ?? null;
  }
  get textContent() {
    return this.nodes.map((node) => node.data).join("");
  }
  set textContent(data) {
    this.nodes = data ? [{ nodeType: 3, data }] : [];
    this.replaced++;
  }
}
const { Node } = globalThis;
beforeAll(() => (globalThis.Node = Element));
afterAll(() => (globalThis.Node = Node));

test("a text that changes keeps its node, and the browser need not check its rules again", () => {
  const speed = new Element();
  say(speed, "48");
  const [node] = speed.nodes;
  for (const text of ["49", "50", "50", "51"]) say(speed, text);
  expect(speed.textContent).toBe("51");
  expect(speed.nodes).toEqual([node]);
  expect(speed.replaced).toBe(1);
});

test("an empty text leaves no node behind, so that :empty still finds it", () => {
  const notice = new Element();
  say(notice, "Loading streets");
  say(notice, "");
  expect(notice.firstChild).toBe(null);
  say(notice, "Welcome");
  expect(notice.textContent).toBe("Welcome");
});

test("an element with more than one node gets one text", () => {
  const button = new Element();
  button.nodes = [{ nodeType: 3, data: "M" }, { nodeType: 1, data: "ap" }];
  say(button, "Close");
  expect(button.nodes).toEqual([{ nodeType: 3, data: "Close" }]);
});

test("the elements of exact keep their nodes, too, although exact replaces them", () => {
  const pose = steady(new Element());
  pose.textContent = "1,2";
  const [node] = pose.nodes;
  // exact compares the text before it writes.
  for (const text of ["1,3", "1,4"]) if (pose.textContent !== text) pose.textContent = text;
  expect(pose.textContent).toBe("1,4");
  expect(pose.nodes).toEqual([node]);
  expect(pose.replaced).toBe(1);
  pose.textContent = "";
  expect(pose.firstChild).toBe(null);
});
