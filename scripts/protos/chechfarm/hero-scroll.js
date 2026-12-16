/* Included inside the archived scene engine on the production homepage. */
var previousTick = null;
var drivenY = null;
var touchPoint = null;
var touchHandled = false;
var lastTouchTime = 0;
var touchSpeed = 0;
var glideSpeed = 0;
var paintedProgress = -1;

function maxProgressPerMs() {
  return 48 / (1000 * ((vok ? VN : F) - 1));
}

function poke(event) {
  // Native navigation (including Skip scene) takes control immediately.
  if (drivenY === null || Math.abs(w.scrollY - drivenY) > 1) {
    drivenY = null;
    glideSpeed = 0;
    want = prog();
  } else if (event && event.type === 'scroll') {
    return; // Notification of the scrollTo already painted by loop().
  }
  if (!raf) raf = requestAnimationFrame(loop);
}

function drive(event, pixels, sampleMs) {
  if (!pixels || !event.cancelable || event.defaultPrevented ||
      d.body.style.overflow === 'hidden' || d.documentElement.matches('.cf-wait, .cfi')) return false;
  var rect = hs.getBoundingClientRect();
  var span = rect.height - innerHeight;
  var offset = -rect.top;
  var destination = offset + pixels;
  if (span <= 0 || (offset < -1 && destination < 0) ||
      (offset > span + 1 && destination > span)) return false;
  if ((pixels > 0 && offset >= span - 1 && cur === 1) ||
      (pixels < 0 && offset <= 1 && cur === 0)) return false;

  event.preventDefault();
  glideSpeed = 0;
  if (previousTick === null && Number.isFinite(event.timeStamp)) previousTick = event.timeStamp;
  // On reversal, discard the unplayed part of the previous gesture.
  var base = drivenY === null || (want - cur) * pixels < 0 ? cur : want;
  // A gesture entering from the page below first travels to the sticky edge.
  if (offset > span) pixels += offset - span;
  if (offset < 0) pixels += offset;
  want = cl(base + pixels / span);
  if (sampleMs > 0) {
    var maxSpeed = 3 * maxProgressPerMs();
    var speed = Math.max(-maxSpeed, Math.min(maxSpeed, pixels / (span * sampleMs)));
    touchSpeed = touchSpeed * speed > 0 ? (touchSpeed + speed) / 2 : speed;
  }
  drivenY = w.scrollY;
  if (!raf) raf = requestAnimationFrame(loop);
  return true;
}

addEventListener('wheel', function(event) {
  if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  var unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
  drive(event, event.deltaY * unit);
}, {passive:false});

addEventListener('touchstart', function(event) {
  touchPoint = event.touches.length === 1 ? event.touches[0] : null;
  touchHandled = false;
  lastTouchTime = event.timeStamp;
  touchSpeed = 0;
  if (drivenY !== null) want = cur;
  glideSpeed = 0;
}, {passive:true});
addEventListener('touchmove', function(event) {
  if (!touchPoint || event.touches.length !== 1) { touchPoint = null; return; }
  var next = event.touches[0];
  var dy = touchPoint.clientY - next.clientY;
  var dx = touchPoint.clientX - next.clientX;
  touchPoint = next;
  var sampleMs = Math.max(1, event.timeStamp - lastTouchTime);
  lastTouchTime = event.timeStamp;
  if (Math.abs(dx) > Math.abs(dy)) { touchSpeed = 0; return; }
  if (drive(event, dy, sampleMs)) touchHandled = true;
  else if (touchHandled && event.cancelable && dy && (cur === 1 && dy > 0 || cur === 0 && dy < 0)) {
    // A canceled touch cannot resume native panning until the finger lifts.
    event.preventDefault();
    drivenY = null;
    w.scrollBy({top:dy, behavior:'instant'});
  }
}, {passive:false});

// A canceled touchmove also cancels native momentum. Continue a quick swipe
// with exponential deceleration, in the same frame budget as direct input.
addEventListener('touchend', function(event) {
  if (touchPoint && touchHandled && drivenY !== null && !event.touches.length &&
      event.timeStamp - lastTouchTime < 90) {
    glideSpeed = touchSpeed;
    if (!raf) raf = requestAnimationFrame(loop);
  }
  touchPoint = null;
}, {passive:true});
addEventListener('touchcancel', function() {
  touchPoint = null;
  glideSpeed = 0;
}, {passive:true});

function loop(now) {
  raf = 0;
  if (drivenY !== null && Math.abs(w.scrollY - drivenY) > 1) {
    drivenY = null;
    glideSpeed = 0;
    want = prog();
  }
  var elapsed = previousTick === null ? 0 : Math.min(50, Math.max(0, now - previousTick));
  if (glideSpeed) {
    var decayMs = 340;
    var decay = Math.exp(-elapsed / decayMs);
    var travel = glideSpeed * decayMs * (1 - decay);
    var budget = elapsed * maxProgressPerMs();
    want = cl(want + Math.sign(travel) * Math.min(Math.abs(travel), budget));
    glideSpeed *= decay;
    if (want === 0 || want === 1 || Math.abs(glideSpeed) < 0.000001) glideSpeed = 0;
  }
  var distance = want - cur;
  var limit = elapsed * maxProgressPerMs();
  if (distance) dir = Math.sign(distance);
  cur = Math.abs(distance) <= limit ? want : cur + dir * limit;
  if (drivenY !== null) {
    var rect = hs.getBoundingClientRect();
    var y = Math.round(w.scrollY + rect.top + cur * (rect.height - innerHeight));
    if (y !== Math.round(w.scrollY)) w.scrollTo({top:y, behavior:'instant'});
    drivenY = w.scrollY;
  }
  if (cur !== paintedProgress) {
    paint(cur);
    w.cfHs(cur);
    paintedProgress = cur;
  }
  if (ready) draw();
  previousTick = cur === want && !glideSpeed ? null : now;
  if (previousTick !== null) raf = requestAnimationFrame(loop);
}
