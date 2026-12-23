(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const context = canvas.getContext("2d");
  const scoreElement = document.getElementById("score");
  const bestElement = document.getElementById("best");
  const livesElement = document.getElementById("lives");
  const overlay = document.getElementById("overlay");
  const overlayKicker = document.getElementById("overlay-kicker");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayCopy = document.getElementById("overlay-copy");
  const startButton = document.getElementById("start-button");
  const startLabel = document.getElementById("start-label");
  const pauseButton = document.getElementById("pause-button");
  const shieldButton = document.getElementById("shield-button");
  const shieldFill = document.getElementById("shield-fill");
  const shieldPercent = document.getElementById("shield-percent");

  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;
  const BEST_SCORE_KEY = "shield-runner-best";
  const input = new Set();
  const stars = Array.from({ length: 105 }, () => ({
    x: Math.random() * WIDTH,
    y: Math.random() * HEIGHT,
    radius: Math.random() * 1.4 + 0.3,
    alpha: Math.random() * 0.45 + 0.12
  }));
  const player = { x: WIDTH / 2, y: HEIGHT - 86, radius: 18, speed: 440 };

  let objects = [];
  let particles = [];
  let mode = "ready";
  let score = 0;
  let best = loadBestScore();
  let lives = 3;
  let shieldCharge = 24;
  let shieldActive = false;
  let shieldTouching = false;
  let invulnerable = 0;
  let distance = 0;
  let bonusScore = 0;
  let elapsed = 0;
  let spawnTimer = 0;
  let roadOffset = 0;
  let pointerX = null;
  let lastTime = 0;

  function loadBestScore() {
    try {
      return Number(window.localStorage.getItem(BEST_SCORE_KEY)) || 0;
    } catch (error) {
      console.warn("Shield Runner could not read the saved best run.", error);
      return 0;
    }
  }

  function saveBestScore() {
    try {
      window.localStorage.setItem(BEST_SCORE_KEY, String(best));
    } catch (error) {
      console.warn("Shield Runner could not save the best run.", error);
    }
  }

  function formatScore(value) {
    return String(value).padStart(5, "0");
  }

  function updateHud() {
    scoreElement.textContent = formatScore(score);
    bestElement.textContent = formatScore(best);
    livesElement.textContent = Array.from({ length: 3 }, (_, index) => index < lives ? "◆" : "◇").join(" ");
    livesElement.setAttribute("aria-label", `${lives} ${lives === 1 ? "life" : "lives"} remaining`);
    const charge = Math.round(shieldCharge);
    shieldFill.style.width = `${charge}%`;
    shieldPercent.textContent = `${charge}%`;
    shieldButton.setAttribute("aria-pressed", String(shieldActive || shieldTouching));
    shieldButton.setAttribute("aria-label", shieldTouching ? "Deactivate shield" : "Activate shield");
    shieldButton.disabled = mode !== "playing" || charge === 0;
    pauseButton.disabled = mode !== "playing" && mode !== "paused";
  }

  function setOverlay(kicker, title, copy, buttonText) {
    overlayKicker.textContent = kicker;
    overlayTitle.textContent = title;
    overlayCopy.textContent = copy;
    startLabel.textContent = buttonText;
    overlay.hidden = false;
  }

  function startGame() {
    score = 0;
    lives = 3;
    shieldCharge = 24;
    shieldActive = false;
    shieldTouching = false;
    invulnerable = 0;
    distance = 0;
    bonusScore = 0;
    elapsed = 0;
    spawnTimer = 0.65;
    objects = [];
    particles = [];
    player.x = WIDTH / 2;
    pointerX = null;
    mode = "playing";
    overlay.hidden = true;
    pauseButton.innerHTML = '<span class="pause-symbol" aria-hidden="true">Ⅱ</span> PAUSE';
    pauseButton.setAttribute("aria-label", "Pause game");
    updateHud();
  }

  function setPaused(paused) {
    if (paused && mode === "playing") {
      mode = "paused";
      shieldActive = false;
      shieldTouching = false;
      setOverlay("FLIGHT CONTROL", "Run on hold.", "Take a breath. Your run is right where you left it.", "RESUME RUN");
      pauseButton.innerHTML = '<span class="pause-symbol" aria-hidden="true">▶</span> RESUME';
      pauseButton.setAttribute("aria-label", "Resume game");
      updateHud();
    } else if (!paused && mode === "paused") {
      mode = "playing";
      overlay.hidden = true;
      pauseButton.innerHTML = '<span class="pause-symbol" aria-hidden="true">Ⅱ</span> PAUSE';
      pauseButton.setAttribute("aria-label", "Pause game");
      updateHud();
    }
  }

  function finishGame() {
    mode = "over";
    shieldActive = false;
    shieldTouching = false;
    if (score > best) {
      best = score;
      saveBestScore();
    }
    updateHud();
    setOverlay("SIGNAL LOST", "Run complete.", `You covered ${score.toLocaleString()} meters. Ready to breach the frontier again?`, "RUN AGAIN");
  }

  function spawnObject() {
    const isCell = Math.random() < 0.25;
    const radius = isCell ? 12 : 18 + Math.random() * 9;
    objects.push({
      x: 52 + Math.random() * (WIDTH - 104),
      y: -radius - 8,
      radius,
      type: isCell ? "cell" : "hazard",
      speed: (isCell ? 220 : 240) + Math.random() * 65 + Math.min(elapsed * 3.2, 145),
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 2.2
    });
  }

  function burst(x, y, color, count) {
    for (let index = 0; index < count; index++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 170;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.35 + Math.random() * 0.45,
        color
      });
    }
  }

  function update(delta) {
    elapsed += delta;
    distance += delta * 19;
    score = Math.floor(distance) + bonusScore;
    roadOffset = (roadOffset + delta * 230) % 70;
    invulnerable = Math.max(0, invulnerable - delta);
    spawnTimer -= delta;

    if (spawnTimer <= 0) {
      spawnObject();
      spawnTimer = Math.max(0.38, 0.88 - elapsed * 0.006) + Math.random() * 0.2;
    }

    const movingRight = input.has("ArrowRight") || input.has("KeyD");
    const movingLeft = input.has("ArrowLeft") || input.has("KeyA");
    if (pointerX !== null) {
      player.x += (pointerX - player.x) * Math.min(1, delta * 13);
    } else {
      player.x += (Number(movingRight) - Number(movingLeft)) * player.speed * delta;
    }
    player.x = Math.max(player.radius + 22, Math.min(WIDTH - player.radius - 22, player.x));

    shieldActive = (input.has("Space") || shieldTouching) && shieldCharge > 0;
    if (shieldActive) {
      shieldCharge = Math.max(0, shieldCharge - delta * 32);
      if (shieldCharge === 0) shieldTouching = false;
    }

    for (let index = objects.length - 1; index >= 0; index--) {
      const object = objects[index];
      object.y += object.speed * delta;
      object.rotation += object.spin * delta;
      const dx = player.x - object.x;
      const dy = player.y - object.y;
      const collisionRadius = player.radius + object.radius * 0.72;

      if (dx * dx + dy * dy < collisionRadius * collisionRadius) {
        if (object.type === "cell") {
          bonusScore += 100;
          shieldCharge = Math.min(100, shieldCharge + 38);
          burst(object.x, object.y, "#62f4e2", 16);
        } else if (shieldActive) {
          burst(object.x, object.y, "#62f4e2", 18);
        } else if (invulnerable <= 0) {
          lives--;
          invulnerable = 1.25;
          burst(object.x, object.y, "#ff7189", 20);
          if (lives <= 0) {
            objects.splice(index, 1);
            finishGame();
            return;
          }
        }
        objects.splice(index, 1);
      } else if (object.y - object.radius > HEIGHT) {
        objects.splice(index, 1);
      }
    }

    particles = particles.filter(particle => {
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.life -= delta;
      return particle.life > 0;
    });

    updateHud();
  }

  function drawBackground() {
    const gradient = context.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, "#0b1821");
    gradient.addColorStop(0.5, "#09141d");
    gradient.addColorStop(1, "#071019");
    context.fillStyle = gradient;
    context.fillRect(0, 0, WIDTH, HEIGHT);

    for (const star of stars) {
      const twinkle = 0.65 + Math.sin(elapsed * 2 + star.x) * 0.35;
      context.globalAlpha = star.alpha * twinkle;
      context.fillStyle = "#b8e4e6";
      context.beginPath();
      context.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;

    const horizon = 150;
    const glow = context.createRadialGradient(WIDTH / 2, horizon, 5, WIDTH / 2, horizon, 430);
    glow.addColorStop(0, "rgba(35, 177, 166, 0.12)");
    glow.addColorStop(1, "rgba(35, 177, 166, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 20, WIDTH, HEIGHT - 20);

    context.save();
    context.strokeStyle = "rgba(77, 183, 179, 0.105)";
    context.lineWidth = 1;
    for (let line = -8; line <= 8; line++) {
      context.beginPath();
      context.moveTo(WIDTH / 2 + line * 10, horizon);
      context.lineTo(WIDTH / 2 + line * 82, HEIGHT);
      context.stroke();
    }
    for (let y = horizon + (roadOffset % 70); y < HEIGHT; y += 70) {
      const progress = (y - horizon) / (HEIGHT - horizon);
      const halfWidth = 16 + progress * 520;
      context.beginPath();
      context.moveTo(WIDTH / 2 - halfWidth, y);
      context.lineTo(WIDTH / 2 + halfWidth, y);
      context.stroke();
    }
    context.restore();

    const edgeFade = context.createLinearGradient(0, 0, 0, HEIGHT);
    edgeFade.addColorStop(0, "rgba(5, 11, 17, .06)");
    edgeFade.addColorStop(1, "rgba(5, 11, 17, .4)");
    context.fillStyle = edgeFade;
    context.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function drawCell(object) {
    context.save();
    context.translate(object.x, object.y);
    context.rotate(object.rotation);
    context.shadowColor = "#62f4e2";
    context.shadowBlur = 20;
    context.strokeStyle = "#91fff0";
    context.lineWidth = 2;
    context.fillStyle = "rgba(35, 196, 184, .22)";
    context.beginPath();
    for (let point = 0; point < 6; point++) {
      const angle = point * Math.PI / 3 - Math.PI / 2;
      const x = Math.cos(angle) * object.radius;
      const y = Math.sin(angle) * object.radius;
      if (point === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    context.fill();
    context.stroke();
    context.shadowBlur = 0;
    context.fillStyle = "#d5fff9";
    context.fillRect(-2, -6, 4, 12);
    context.fillRect(-6, -2, 12, 4);
    context.restore();
  }

  function drawHazard(object) {
    context.save();
    context.translate(object.x, object.y);
    context.rotate(object.rotation);
    context.shadowColor = "rgba(255, 104, 119, .55)";
    context.shadowBlur = 17;
    const gradient = context.createRadialGradient(-5, -7, 2, 0, 0, object.radius);
    gradient.addColorStop(0, "#ffc084");
    gradient.addColorStop(0.4, "#ed6f70");
    gradient.addColorStop(1, "#773b50");
    context.fillStyle = gradient;
    context.beginPath();
    for (let point = 0; point < 9; point++) {
      const angle = point * Math.PI * 2 / 9;
      const radius = object.radius * (0.82 + Math.sin(point * 4.7) * 0.12);
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (point === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    context.fill();
    context.restore();
  }

  function drawPlayer() {
    if (invulnerable > 0 && Math.floor(invulnerable * 12) % 2 === 0) return;
    context.save();
    context.translate(player.x, player.y);

    if (shieldActive) {
      context.strokeStyle = "rgba(98, 244, 226, .85)";
      context.lineWidth = 2;
      context.shadowColor = "#62f4e2";
      context.shadowBlur = 22;
      context.beginPath();
      context.arc(0, 0, 34 + Math.sin(elapsed * 10) * 2, 0, Math.PI * 2);
      context.stroke();
    }

    context.shadowColor = "#62f4e2";
    context.shadowBlur = 20;
    context.fillStyle = "#8fffee";
    context.beginPath();
    context.moveTo(0, -24);
    context.lineTo(19, 17);
    context.lineTo(0, 11);
    context.lineTo(-19, 17);
    context.closePath();
    context.fill();

    context.shadowBlur = 0;
    context.fillStyle = "#eafffc";
    context.beginPath();
    context.moveTo(0, -13);
    context.lineTo(7, 8);
    context.lineTo(-7, 8);
    context.closePath();
    context.fill();

    context.fillStyle = "#ffb978";
    context.beginPath();
    context.moveTo(-5, 17);
    context.lineTo(0, 25 + Math.random() * 7);
    context.lineTo(5, 17);
    context.closePath();
    context.fill();
    context.restore();
  }

  function draw() {
    drawBackground();
    for (const object of objects) {
      if (object.type === "cell") drawCell(object);
      else drawHazard(object);
    }
    for (const particle of particles) {
      context.globalAlpha = Math.min(1, particle.life * 2.5);
      context.fillStyle = particle.color;
      context.beginPath();
      context.arc(particle.x, particle.y, 2.5, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    drawPlayer();
  }

  function frame(time) {
    const delta = Math.min((time - lastTime) / 1000 || 0, 0.04);
    lastTime = time;
    if (mode === "playing") update(delta);
    draw();
    window.requestAnimationFrame(frame);
  }

  function setPointerPosition(event) {
    const bounds = canvas.getBoundingClientRect();
    pointerX = (event.clientX - bounds.left) * WIDTH / bounds.width;
  }

  startButton.addEventListener("click", () => {
    if (mode === "paused") setPaused(false);
    else startGame();
  });

  pauseButton.addEventListener("click", () => {
    if (mode === "playing") setPaused(true);
    else if (mode === "paused") setPaused(false);
  });

  shieldButton.addEventListener("click", () => {
    if (mode === "playing" && shieldCharge > 0) shieldTouching = !shieldTouching;
  });

  window.addEventListener("keydown", event => {
    if (["ArrowLeft", "ArrowRight", "Space"].includes(event.code)) event.preventDefault();
    input.add(event.code);
    if (event.code === "KeyP" && (mode === "playing" || mode === "paused")) {
      setPaused(mode === "playing");
    }
    if (event.code === "Enter" && (mode === "ready" || mode === "over")) startGame();
  });

  window.addEventListener("keyup", event => input.delete(event.code));
  window.addEventListener("blur", () => {
    input.clear();
    pointerX = null;
    if (mode === "playing") setPaused(true);
  });

  canvas.addEventListener("pointerdown", event => {
    setPointerPosition(event);
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (event.buttons > 0) setPointerPosition(event);
  });
  canvas.addEventListener("pointerup", () => { pointerX = null; });
  canvas.addEventListener("pointercancel", () => { pointerX = null; });

  updateHud();
  window.requestAnimationFrame(frame);
})();
