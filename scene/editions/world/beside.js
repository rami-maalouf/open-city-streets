// let a worker answer one question beside the page. it ends with its answer.
export function beside(file, question, signal) {
  const worker = new Worker(new URL(file, import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data));
    worker.onerror = () => reject(Error(file + " did not answer"));
    signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    worker.postMessage(question);
  }).finally(() => worker.terminate());
}
