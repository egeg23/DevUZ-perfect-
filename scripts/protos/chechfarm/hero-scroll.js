/* Included inside the archived scene engine on the production homepage. */
var previousTick = null;
var drivenY = null;
var touchPoint = null;
var touchHandled = false;

function poke() {
  // Native navigation (including Skip scene) takes control immediately.
  if (drivenY === null || Math.abs(w.scrollY - drivenY) > 1) {
    drivenY = null;
    want = prog();
  }
  if (!raf) raf = requestAnimationFrame(loop);
}

function drive(event, pixels) {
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
  // On reversal, discard the unplayed part of the previous gesture.
  var base = drivenY === null || (want - cur) * pixels < 0 ? cur : want;
  // A gesture entering from the page below first travels to the sticky edge.
  if (offset > span) pixels += offset - span;
  if (offset < 0) pixels += offset;
  want = cl(base + pixels / span);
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
}, {passive:true});
addEventListener('touchmove', function(event) {
  if (!touchPoint || event.touches.length !== 1) { touchPoint = null; return; }
  var next = event.touches[0];
  var dy = touchPoint.clientY - next.clientY;
  var dx = touchPoint.clientX - next.clientX;
  touchPoint = next;
  if (Math.abs(dx) > Math.abs(dy)) return;
  if (drive(event, dy)) touchHandled = true;
  else if (touchHandled && event.cancelable && dy && (cur === 1 && dy > 0 || cur === 0 && dy < 0)) {
    // A canceled touch cannot resume native panning until the finger lifts.
    event.preventDefault();
    drivenY = null;
    w.scrollBy({top:dy, behavior:'instant'});
  }
}, {passive:false});

function loop(now) {
  raf = 0;
  if (drivenY !== null && Math.abs(w.scrollY - drivenY) > 1) {
    drivenY = null;
    want = prog();
  }
  var elapsed = previousTick === null ? 0 : Math.min(50, Math.max(0, now - previousTick));
  var distance = want - cur;
  var limit = 48 * elapsed / (1000 * ((vok ? VN : F) - 1));
  if (distance) dir = Math.sign(distance);
  cur = Math.abs(distance) <= limit ? want : cur + dir * limit;
  if (drivenY !== null) {
    var rect = hs.getBoundingClientRect();
    var y = Math.round(w.scrollY + rect.top + cur * (rect.height - innerHeight));
    if (y !== Math.round(w.scrollY)) w.scrollTo({top:y, behavior:'instant'});
    drivenY = w.scrollY;
  }
  paint(cur);
  w.cfHs(cur);
  if (ready) draw();
  previousTick = cur === want ? null : now;
  if (cur !== want) raf = requestAnimationFrame(loop);
}
