"use strict";

document.documentElement.classList.add("js");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function safeStorage(action, key, value) {
  try {
    if (action === "get") return window.localStorage.getItem(key);
    window.localStorage.setItem(key, value);
  } catch (error) {
    console.warn(`yt2karaoke: local storage unavailable (${error.message})`);
  }
  return null;
}

function initNav() {
  const toggle = document.querySelector(".nav-toggle");
  const links = document.getElementById("nav-links");
  if (!toggle || !links) return;
  const setOpen = (open) => {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    links.classList.toggle("is-open", open);
  };
  toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"));
  links.addEventListener("click", (event) => {
    if (event.target.closest("a")) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && links.classList.contains("is-open")) {
      setOpen(false);
      toggle.focus();
    }
  });
}

// Original example lyrics; durations in seconds per word.
const SONG = [
  [["Turn", .45], ["the", .3], ["lights", .5], ["down", .5], ["low", .9]],
  [["grab", .45], ["the", .3], ["mic", .55], ["and", .3], ["let", .4], ["it", .3], ["go", .9]],
  [["every", .55], ["word", .5], ["lights", .5], ["up", .4], ["in", .3], ["time", .9]],
  [["the", .3], ["stage", .55], ["is", .35], ["yours", .6], ["tonight", 1.1]],
];
const SINGERS = ["Sam & the Kitchen Choir", "Aunt Rosa", "The Night Shift", "You, probably"];

function renderLine(element, line) {
  element.replaceChildren(...line.map(([text]) => {
    const span = document.createElement("span");
    span.className = "word";
    span.textContent = text;
    return span;
  }));
}

function initStage() {
  const box = document.getElementById("lyrics");
  const stage = document.querySelector(".stage");
  if (!box || !stage) return;
  const [current, next] = box.querySelectorAll(".lyric-line");
  const progress = document.getElementById("stage-progress");
  const singer = document.getElementById("stage-singer");
  const songLength = SONG.flat().reduce((sum, [, d]) => sum + d, 0) + SONG.length * .6;

  let lineIndex = 0;
  let lineStart = 0;
  let elapsedBefore = 0;
  let round = 0;

  const showLine = (index) => {
    renderLine(current, SONG[index]);
    renderLine(next, SONG[(index + 1) % SONG.length]);
  };
  showLine(0);

  if (reducedMotion) {
    current.querySelectorAll(".word").forEach((word, i) => {
      if (i < 3) word.style.setProperty("--p", "100%");
    });
    progress.style.width = "35%";
    return;
  }

  stage.classList.add("is-playing");

  const tick = (now) => {
    if (!lineStart) lineStart = now;
    const line = SONG[lineIndex];
    const t = (now - lineStart) / 1000;
    const words = current.querySelectorAll(".word");
    let acc = 0;
    line.forEach(([, duration], i) => {
      const p = Math.min(Math.max((t - acc) / duration, 0), 1);
      if (words.length === line.length) {
        words[i].style.setProperty("--p", `${(p * 100).toFixed(1)}%`);
        words[i].classList.toggle("sung", p > 0 && p < 1);
      }
      acc += duration;
    });
    progress.style.width = `${Math.min(((elapsedBefore + t) / songLength) * 100, 100)}%`;

    if (t > acc + .6) {
      elapsedBefore += acc + .6;
      lineIndex = (lineIndex + 1) % SONG.length;
      if (lineIndex === 0) {
        elapsedBefore = 0;
        round += 1;
        singer.textContent = SINGERS[round % SINGERS.length];
      }
      current.classList.add("swap");
      next.classList.add("swap");
      window.setTimeout(() => {
        showLine(lineIndex);
        current.classList.remove("swap");
        next.classList.remove("swap");
      }, 200);
      lineStart = now + 200;
    }
    window.requestAnimationFrame(tick);
  };
  window.requestAnimationFrame(tick);
}

function initMixer() {
  const slider = document.getElementById("guide");
  const output = document.getElementById("guide-out");
  const eq = document.getElementById("eq");
  if (!slider || !output || !eq) return;
  const update = () => {
    const value = Number(slider.value);
    output.textContent = `${value}%`;
    slider.style.setProperty("--fill", `${value}%`);
    slider.setAttribute("aria-valuetext", value === 0 ? "0%, you sing solo" : `${value}% of the original singer`);
    eq.style.setProperty("--eq-alpha", (.25 + value / 133).toFixed(2));
  };
  slider.addEventListener("input", update);
  update();
}

function initTabs() {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const select = (tab, focus) => {
    tabs.forEach((other) => {
      const selected = other === tab;
      other.setAttribute("aria-selected", String(selected));
      other.tabIndex = selected ? 0 : -1;
      document.getElementById(other.getAttribute("aria-controls")).hidden = !selected;
    });
    if (focus) tab.focus();
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(tab, false));
    tab.addEventListener("keydown", (event) => {
      const moves = { ArrowRight: 1, ArrowLeft: -1, Home: -index, End: tabs.length - 1 - index };
      if (!(event.key in moves)) return;
      event.preventDefault();
      select(tabs[(index + moves[event.key] + tabs.length) % tabs.length], true);
    });
  });
}

function initCopy() {
  document.querySelectorAll("[data-copy]").forEach((button) => {
    button.addEventListener("click", async () => {
      const code = document.getElementById(button.dataset.copy).querySelector("code");
      const text = [...code.childNodes]
        .filter((node) => !(node.nodeType === 1 && node.classList.contains("c")))
        .map((node) => node.textContent)
        .join("")
        .trim();
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = "Copied";
        button.classList.add("is-done");
      } catch (error) {
        console.warn(`yt2karaoke: copy failed (${error.message})`);
        button.textContent = "Select and copy";
      }
      window.setTimeout(() => {
        button.textContent = "Copy";
        button.classList.remove("is-done");
      }, 2000);
    });
  });
}

function initReveal() {
  const items = document.querySelectorAll(".reveal");
  if (reducedMotion || !("IntersectionObserver" in window)) {
    items.forEach((item) => item.classList.add("is-visible"));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    });
  }, { rootMargin: "0px 0px -8% 0px" });
  items.forEach((item) => observer.observe(item));
}

// New Year's Eve 2027 promotion: shown until the end of January 1, 2027 local time.
const NEW_YEAR = new Date(2027, 0, 1, 0, 0, 0);
const NYE_ENDS = new Date(2027, 0, 2, 0, 0, 0);
const NYE_DISMISS_KEY = "yt2karaoke-nye-2027-dismissed";

function launchConfetti(canvas) {
  if (reducedMotion || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.scale(ratio, ratio);
  const colors = ["#ffcf5a", "#ff5c7a", "#8d73ff", "#6ee7b7", "#ffffff"];
  const pieces = Array.from({ length: 160 }, () => ({
    x: width / 2 + (Math.random() - .5) * 120,
    y: height * .55,
    vx: (Math.random() - .5) * 14,
    vy: -Math.random() * 16 - 6,
    size: Math.random() * 7 + 4,
    spin: Math.random() * Math.PI,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));
  const start = performance.now();
  const frame = (now) => {
    ctx.clearRect(0, 0, width, height);
    pieces.forEach((p) => {
      p.vy += .35;
      p.vx *= .99;
      p.x += p.vx;
      p.y += p.vy;
      p.spin += .15;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    });
    if (now - start < 4000) window.requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, width, height);
  };
  window.requestAnimationFrame(frame);
}

function initNewYear() {
  if (Date.now() >= NYE_ENDS.getTime()) return;

  const banner = document.getElementById("nye");
  const section = document.getElementById("new-year");
  const navItem = document.querySelector(".nav-nye");
  const clock = document.getElementById("nye-clock");
  const cells = section ? Object.fromEntries(
    [...section.querySelectorAll("[data-unit]")].map((el) => [el.dataset.unit, el]),
  ) : {};

  if (section) section.hidden = false;
  if (navItem) navItem.hidden = false;
  if (banner && safeStorage("get", NYE_DISMISS_KEY) !== "1") banner.hidden = false;

  document.getElementById("nye-close")?.addEventListener("click", () => {
    banner.hidden = true;
    safeStorage("set", NYE_DISMISS_KEY, "1");
  });

  const pop = document.getElementById("pop");
  const canvas = document.getElementById("confetti");
  pop?.addEventListener("click", () => launchConfetti(canvas));

  const pad = (n) => String(n).padStart(2, "0");
  let celebrated = false;
  const update = () => {
    const left = Math.max(NEW_YEAR.getTime() - Date.now(), 0);
    const d = Math.floor(left / 86400000);
    const h = Math.floor(left / 3600000) % 24;
    const m = Math.floor(left / 60000) % 60;
    const s = Math.floor(left / 1000) % 60;
    if (cells.d) {
      cells.d.textContent = pad(d);
      cells.h.textContent = pad(h);
      cells.m.textContent = pad(m);
      cells.s.textContent = pad(s);
    }
    if (clock) clock.textContent = left ? `${d}d ${pad(h)}h ${pad(m)}m ${pad(s)}s` : "Happy 2027!";
    if (!left && !celebrated && section) {
      celebrated = true;
      section.classList.add("is-midnight");
      document.getElementById("nye-title").textContent = "Happy 2027! Keep singing.";
      launchConfetti(canvas);
    }
  };
  update();
  window.setInterval(update, 1000);
}

function initVideo() {
  const box = document.getElementById("xmas-video");
  const trigger = box?.querySelector(".video-play");
  if (!trigger) return;
  trigger.addEventListener("click", (event) => {
    event.preventDefault();
    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(box.dataset.videoId)}?autoplay=1&rel=0`;
    iframe.title = box.dataset.videoTitle;
    iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.addEventListener("error", () => console.error("yt2karaoke: the karaoke video failed to load"));
    trigger.replaceWith(iframe);
    iframe.focus();
  });
}

initNav();
initStage();
initMixer();
initTabs();
initCopy();
initReveal();
initVideo();
initNewYear();

const year = document.getElementById("year");
if (year) year.textContent = String(new Date().getFullYear());
