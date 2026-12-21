/* Each pair of consecutive hero posters bounds one complete clip. */
var chapterCount = hs.querySelectorAll('.hs-p').length - 1;
var clip = null;
var drivenY = null;
var wheelTime = -Infinity;
var wheelCaptured = false;
var touchOrigin = null;
var touchCaptured = false;

function poke() {
  if (drivenY === null || Math.abs(w.scrollY - drivenY) > 1) {
    // Links, the scrollbar and scroll restoration remain native.
    clip = null;
    drivenY = null;
    cur = want = prog();
  }
  if (!raf) raf = requestAnimationFrame(loop);
}

function trigger(event, pixels) {
  if (!pixels || chapterCount < 1 || !event.cancelable || event.defaultPrevented ||
      d.body.style.overflow === 'hidden' || d.documentElement.matches('.cf-wait, .cfi')) return false;
  var rect = hs.getBoundingClientRect();
  var span = rect.height - innerHeight;
  var offset = -rect.top;
  if (span <= 0 || (offset < -1 && offset + pixels < 0) ||
      (offset > span + 1 && offset + pixels > span)) return false;

  if (!clip) {
    // Use the physical position when the user re-enters from outside.
    if (drivenY === null) cur = cl(offset / span);
    var position = cur * chapterCount;
    var next = pixels > 0 ? Math.floor(position + 0.00001) + 1 : Math.ceil(position - 0.00001) - 1;
    if (next < 0 || next > chapterCount) return false;
    want = next / chapterCount;
    dir = Math.sign(want - cur);
    // Constant speed for 80% of the time, then linear braking to rest.
    // The integral of that velocity over the whole clip is 0.9.
    var duration = Math.abs(want - cur) * ((VN || F) - 1) * 1000 / (48 * 0.9);
    clip = {from:cur, to:want, duration:duration, elapsed:0, last:null};
    drivenY = w.scrollY;
    if (!raf) raf = requestAnimationFrame(loop);
  }
  event.preventDefault();
  return true;
}

addEventListener('wheel', function(event) {
  if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  var sameGesture = event.timeStamp - wheelTime < 180;
  wheelTime = event.timeStamp;
  if (sameGesture && wheelCaptured) {
    if (event.cancelable) event.preventDefault();
    return;
  }
  var unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
  wheelCaptured = trigger(event, event.deltaY * unit);
}, {passive:false});

addEventListener('touchstart', function(event) {
  touchOrigin = event.touches.length === 1 ? event.touches[0] : null;
  touchCaptured = false;
}, {passive:true});
addEventListener('touchmove', function(event) {
  if (!touchOrigin || event.touches.length !== 1) return;
  if (touchCaptured) {
    if (event.cancelable) event.preventDefault();
    return;
  }
  var dy = touchOrigin.clientY - event.touches[0].clientY;
  var dx = touchOrigin.clientX - event.touches[0].clientX;
  if (Math.abs(dy) < 6 || Math.abs(dx) > Math.abs(dy)) return;
  touchCaptured = trigger(event, dy);
}, {passive:false});

function loop(now) {
  raf = 0;
  if (clip && Math.abs(w.scrollY - drivenY) > 1) {
    clip = null;
    drivenY = null;
    cur = want = prog();
  }
  if (clip) {
    if (clip.last !== null) clip.elapsed += Math.min(50, Math.max(0, now - clip.last));
    clip.last = now;
    var t = Math.min(1, clip.elapsed / clip.duration);
    var brake = Math.max(0, t - 0.8);
    var progress = (t - 2.5 * brake * brake) / 0.9;
    cur = t === 1 ? clip.to : clip.from + (clip.to - clip.from) * progress;
    want = clip.to;
    var rect = hs.getBoundingClientRect();
    var y = Math.round(w.scrollY + rect.top + cur * (rect.height - innerHeight));
    if (y !== Math.round(w.scrollY)) w.scrollTo({top:y, behavior:'instant'});
    drivenY = w.scrollY;
    if (t === 1) clip = null;
  }
  paint(cur);
  w.cfHs(cur);
  if (ready) draw();
  if (clip) raf = requestAnimationFrame(loop);
}
