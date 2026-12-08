(() => {
  const TOTAL_FRAMES = 238;
  const FRAME_PATH = (index) =>
    `frames/ezgif-frame-${String(index + 1).padStart(3, "0")}.jpg`;

  const canvas = document.getElementById("sequence-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const stage = document.getElementById("scroll-stage");

  const loader = document.getElementById("loader");
  const loaderBar = document.getElementById("loader-bar");
  const loaderStatus = document.getElementById("loader-status");

  const frameCounter = document.getElementById("frame-counter");
  const progressPct = document.getElementById("progress-pct");
  const preloadBadge = document.getElementById("preload-badge");
  const scrubber = document.getElementById("scrubber");

  const fitToggle = document.getElementById("fit-toggle");
  const fitLabel = document.getElementById("fit-label");
  const autoplayBtn = document.getElementById("autoplay-btn");
  const autoplayLabel = document.getElementById("autoplay-label");
  const replayBtn = document.getElementById("replay-btn");

  const beatIntro = document.getElementById("beat-intro");
  const beatMid = document.getElementById("beat-mid");
  const beatEnd = document.getElementById("beat-end");
  const hudTop = document.getElementById("hud-top");
  const hudBottom = document.getElementById("hud-bottom");

  const frames = new Array(TOTAL_FRAMES);
  let loadedCount = 0;
  let initialReady = false;

  // Rendering & smooth scroll state
  let fitMode = "cover"; // "cover" | "contain"
  let targetFrame = 0;
  let currentFrame = 0;
  let lastDrawnIndex = -1;
  let isAutoPlaying = false;
  let isScrubbing = false;

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lastDrawnIndex = -1;
    drawFrame(Math.round(currentFrame));
  }

  function findNearestLoaded(index) {
    if (frames[index] && frames[index].complete && frames[index].naturalWidth > 0) {
      return frames[index];
    }
    for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
      const prev = index - offset;
      if (prev >= 0 && frames[prev]?.complete && frames[prev].naturalWidth > 0) {
        return frames[prev];
      }
      const next = index + offset;
      if (next < TOTAL_FRAMES && frames[next]?.complete && frames[next].naturalWidth > 0) {
        return frames[next];
      }
    }
    return null;
  }

  function drawFrame(index) {
    const clamped = Math.max(0, Math.min(TOTAL_FRAMES - 1, index));
    const img = findNearestLoaded(clamped);
    if (!img) return;

    const cw = window.innerWidth;
    const ch = window.innerHeight;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;

    const scale =
      fitMode === "cover"
        ? Math.max(cw / iw, ch / ih)
        : Math.min(cw / iw, ch / ih);

    const drawW = iw * scale;
    const drawH = ih * scale;
    const dx = (cw - drawW) * 0.5;
    const dy = (ch - drawH) * 0.5;

    ctx.fillStyle = "#070709";
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, dx, dy, drawW, drawH);
    lastDrawnIndex = clamped;
  }

  function updateHUD(frameFloat) {
    const idx = Math.max(0, Math.min(TOTAL_FRAMES - 1, Math.round(frameFloat)));
    const pct = Math.round((idx / (TOTAL_FRAMES - 1)) * 100);

    frameCounter.textContent = `FRAME ${String(idx + 1).padStart(3, "0")} / ${TOTAL_FRAMES}`;
    progressPct.textContent = `${pct}%`;

    if (!isScrubbing) {
      scrubber.value = String(idx);
    }

    beatIntro.classList.toggle("visible", idx <= 12);
    beatMid.classList.toggle("visible", idx >= 95 && idx <= 145);
    beatEnd.classList.toggle("visible", idx >= TOTAL_FRAMES - 10);
  }

  function getMaxScroll() {
    return Math.max(1, stage.offsetHeight - window.innerHeight);
  }

  function syncTargetFromScroll() {
    if (isScrubbing) return;
    const rect = stage.getBoundingClientRect();
    const scrolled = Math.max(0, -rect.top);
    const progress = Math.max(0, Math.min(1, scrolled / getMaxScroll()));
    targetFrame = progress * (TOTAL_FRAMES - 1);

    const pastStage = rect.bottom <= window.innerHeight * 0.35;
    if (hudTop) hudTop.classList.toggle("hud-hidden", pastStage);
    if (hudBottom) hudBottom.classList.toggle("hud-hidden", pastStage);
  }

  function scrollToFrame(frameIndex) {
    const progress = Math.max(0, Math.min(1, frameIndex / (TOTAL_FRAMES - 1)));
    const top = stage.offsetTop + progress * getMaxScroll();
    window.scrollTo({ top, behavior: "auto" });
  }

  function setAutoPlay(active) {
    isAutoPlaying = active;
    autoplayBtn.classList.toggle("active", active);
    autoplayLabel.textContent = active ? "Pause" : "Auto-Play";
  }

  // Smooth animation loop
  let lastTime = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (isAutoPlaying) {
      const nextFrame = targetFrame + dt * 28; // ~28 fps auto-scroll
      if (nextFrame >= TOTAL_FRAMES - 1) {
        targetFrame = TOTAL_FRAMES - 1;
        scrollToFrame(targetFrame);
        setAutoPlay(false);
      } else {
        targetFrame = nextFrame;
        scrollToFrame(targetFrame);
      }
    }

    // Lerp currentFrame toward targetFrame for silky-smooth scrubbing
    const diff = targetFrame - currentFrame;
    if (Math.abs(diff) > 0.01) {
      currentFrame += diff * Math.min(1, dt * 16);
    } else {
      currentFrame = targetFrame;
    }

    const rounded = Math.round(currentFrame);
    if (rounded !== lastDrawnIndex) {
      drawFrame(rounded);
      updateHUD(currentFrame);
    }

    requestAnimationFrame(tick);
  }

  // Progressive preloader: load keyframes first, then fill in remaining frames
  function buildLoadOrder() {
    const order = [];
    const seen = new Set();
    const strides = [16, 8, 4, 2, 1];
    for (const step of strides) {
      for (let i = 0; i < TOTAL_FRAMES; i += step) {
        if (!seen.has(i)) {
          seen.add(i);
          order.push(i);
        }
      }
    }
    return order;
  }

  function preloadFrames() {
    const order = buildLoadOrder();
    const CONCURRENCY = 8;
    let cursor = 0;

    function onFrameSettled(index) {
      loadedCount++;
      const pct = Math.round((loadedCount / TOTAL_FRAMES) * 100);
      loaderBar.style.width = `${pct}%`;
      loaderStatus.textContent = `Loading frames ${loadedCount} / ${TOTAL_FRAMES}`;
      preloadBadge.textContent =
        loadedCount === TOTAL_FRAMES ? "All 238 ready" : `Buffering ${pct}%`;
      if (loadedCount === TOTAL_FRAMES) {
        preloadBadge.classList.add("ready");
      }

      if (index === 0) {
        drawFrame(Math.round(currentFrame));
      }

      // Unlock experience once first 24 priority frames are loaded
      if (!initialReady && loadedCount >= 24) {
        initialReady = true;
        loader.classList.add("hidden");
      }
    }

    function next() {
      if (cursor >= order.length) return;
      const idx = order[cursor++];
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        frames[idx] = img;
        onFrameSettled(idx);
        next();
      };
      img.onerror = () => {
        onFrameSettled(idx);
        next();
      };
      img.src = FRAME_PATH(idx);
    }

    for (let i = 0; i < CONCURRENCY; i++) {
      next();
    }
  }

  // Event listeners
  window.addEventListener("scroll", () => {
    if (isAutoPlaying && !isScrubbing) {
      // Allow manual wheel/touch to stop auto-play if user scrolls manually
    }
    syncTargetFromScroll();
  }, { passive: true });

  window.addEventListener("wheel", () => {
    if (isAutoPlaying) setAutoPlay(false);
  }, { passive: true });

  window.addEventListener("touchstart", () => {
    if (isAutoPlaying) setAutoPlay(false);
  }, { passive: true });

  window.addEventListener("resize", resizeCanvas);

  fitToggle.addEventListener("click", () => {
    fitMode = fitMode === "cover" ? "contain" : "cover";
    fitLabel.textContent = fitMode === "cover" ? "Fill" : "Fit";
    lastDrawnIndex = -1;
    drawFrame(Math.round(currentFrame));
  });

  autoplayBtn.addEventListener("click", () => {
    if (!isAutoPlaying && targetFrame >= TOTAL_FRAMES - 2) {
      targetFrame = 0;
      currentFrame = 0;
      scrollToFrame(0);
    }
    setAutoPlay(!isAutoPlaying);
  });

  replayBtn.addEventListener("click", () => {
    setAutoPlay(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  scrubber.addEventListener("input", () => {
    isScrubbing = true;
    setAutoPlay(false);
    const val = Number(scrubber.value);
    targetFrame = val;
    scrollToFrame(val);
    updateHUD(val);
  });

  scrubber.addEventListener("change", () => {
    isScrubbing = false;
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      autoplayBtn.click();
    }
  });

  // Init
  resizeCanvas();
  syncTargetFromScroll();
  updateHUD(0);
  preloadFrames();
  requestAnimationFrame(tick);
})();
