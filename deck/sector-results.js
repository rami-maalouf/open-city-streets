import { clock } from "./sprint.js";
import { place } from "./location.js";
import { progress } from "./progress.js";

function valid(prior, count) {
  return Array.isArray(prior) && prior.length === count && prior.every(t => Number.isSafeInteger(t) && t > 0);
}

export function bestSectors(prior, current) {
  return valid(prior, current.length) ? current.map((time, i) => Math.min(time, prior[i])) : current;
}

// use gate-to-gate durations from completed attempts only. the ghost and the
// best collection of sectors can belong to entirely different runs.
export function sectors(splits, prior) {
  const durations = splits.map((tick, i) => tick - (splits[i - 1] ?? 0));
  const compare = valid(prior, durations.length);
  const rows = durations.map((time, i) => ({
    time,
    best: compare ? Math.min(time, prior[i]) : time,
    delta: compare ? time - prior[i] : null,
  }));
  let loss = 0, index = -1;
  rows.forEach(({delta}, i) => {
    if (delta > loss) { loss = delta; index = i; }
  });
  return { rows, total: rows.reduce((sum, r) => sum + r.best, 0), loss, index };
}

export function trialResults(ui, retry, leave, poster) {
  const panel = document.createElement("section");
  panel.className = "solo-finish";
  panel.tabIndex = -1;
  panel.hidden = true;
  panel.setAttribute("aria-label", "Time trial results");
  panel.innerHTML = `
    <div class="trial-caption"></div>
    <h2></h2>
    <div class="trial-breakdown" tabindex="0">
      <table><thead><tr><th>Sector</th><th>Run</th><th>Change</th><th>Best</th></tr></thead><tbody></tbody></table>
    </div>
    <div class="trial-total">Theoretical best <strong></strong></div>
    <p></p>
    <button type="button" class="trial-poster" hidden>Show this run at Yonge and Dundas</button>
    <div class="trial-actions"><button type="button">Free drive</button><button type="button" class="trial-retry">Retry</button></div>`;
  ui.append(panel);
  const el = s => panel.querySelector(s);
  el(".trial-actions button").onclick = leave;
  el(".trial-retry").onclick = retry;
  el(".trial-poster").onclick = poster;
  const memory = new Map();
  function show(race, car, weather) {
    const { route, id, name } = race.course;
    const key = [place.key, "sectors-v1", id, route.gates.join(","), car, weather].join("/");
    let prior = memory.get(key);
    try { prior ??= JSON.parse(progress.getItem(key)); } catch {}
    const {rows, total, index, loss} = sectors(race.splits, prior);
    const bests = rows.map(row => row.best);
    memory.set(key, bests);
    try { progress.setItem(key, JSON.stringify(bests), bestSectors); } catch {}
    const label = i => (i === 0 ? "Start" : i) + " → " + (i === rows.length-1 ? "Finish" : i+1);
    el(".trial-caption").textContent = name + (race.record ? " · Personal best" : " · Finished");
    el("h2").textContent = clock(race.elapsed);
    el("tbody").innerHTML = rows.map(({time,delta,best}, i) => {
      const diff = delta === null ? "–" : (delta > 0 ? "+" : "") + (delta / 60).toFixed(2);
      return `<tr${i === index ? ' class="focus-sector"' : ""}><th scope="row">${label(i)}</th><td>${clock(time)}</td><td class="${delta < 0 ? "faster" : ""}">${diff}</td><td>${clock(best)}</td></tr>`;
    }).join("");
    el(".trial-total strong").textContent = clock(total);
    el("p").textContent = index >= 0 ? label(index) + " has the most time to gain · " + (loss / 60).toFixed(2) + " s" :
      rows[0].delta === null ? "First run in this car and weather. Retry to compare sectors." : "You matched or beat every sector best.";
    // the course ends below the big screen of the mall.
    el(".trial-poster").hidden = !(place.key === "toronto-drive" && id === "eaton");
    panel.hidden = false;
    el(".trial-breakdown").scrollTop = 0;
    panel.focus({preventScroll:true});
  }
  return { panel, show };
}
