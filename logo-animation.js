/*
  Animated logo, shared by every page that shows it.

  Browsers can refuse to autoplay even a muted video (Safari's "Never Auto-Play", iPhone Low Power Mode),
  but those rules don't apply to images. So: video first, then the same clip as an animated image, then the still logo.

  Load this in <head> (raise the ?v= number there when this file changes), then call AnimatedLogo.start(element) right after the markup:

    <div class="hero-logo">
      <img src="still-logo.png" alt="...">
      <div class="hero-logo-media" data-first-frame="first-frame.jpg" data-animated-mp4="clip.mp4" data-animated-avif="clip.avif" aria-hidden="true">
        <video muted playsinline preload="none"><source ...></video>
      </div>
    </div>

  The still logo shows by default; the "is-animated" class swaps in .hero-logo-media.
*/
window.AnimatedLogo = (function () {
  var WAIT_MS = 5000;

  function start(logo) {
    // The logo is hidden on small screens, so nothing is downloaded there
    if (!window.matchMedia('(min-width: 769px) and (prefers-reduced-motion: no-preference)').matches) return;

    var media = logo.querySelector('.hero-logo-media');
    var video = media.querySelector('video');
    var sources = video.querySelectorAll('source');
    var settled = false; // true once the video is playing or has been given up on
    var lastActivity = Date.now();
    var timer;

    var firstFrame = new Image();
    firstFrame.alt = '';
    firstFrame.src = media.getAttribute('data-first-frame');
    media.appendChild(firstFrame);

    function removeFirstFrame() {
      if (firstFrame.parentNode) firstFrame.parentNode.removeChild(firstFrame);
    }

    function useAnimatedImage() {
      if (settled) return;
      settled = true;
      clearInterval(timer);

      // Only Safari can show an MP4 as an image, and it decodes that far faster than AVIF.
      // Images can loop, so the MP4's last frame lasts an hour and the AVIF is set to play once.
      var isSafari = /Apple/.test(navigator.vendor);
      var url = media.getAttribute(isSafari ? 'data-animated-mp4' : 'data-animated-avif');
      var image = new Image();
      image.alt = '';
      // Added only once fully loaded, so it plays smoothly and from the beginning
      image.onload = function () {
        media.appendChild(image);
        removeFirstFrame();
      };
      image.onerror = function () { logo.classList.remove('is-animated'); };
      // On a refresh, Safari reuses the already-played image and shows only its last frame. A blob URL is new each
      // time, so the clip restarts; force-cache avoids downloading it again. Pages opened from disk can't always
      // fetch, so those use the file directly.
      fetch(url, { cache: 'force-cache' })
        .then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.blob();
        })
        .then(function (blob) { image.src = URL.createObjectURL(blob); })
        .catch(function () { image.src = url; });

      // Removing the video also stops its download
      video.pause();
      media.removeChild(video);
    }

    function play() {
      var attempt = video.play();
      if (!attempt) return;
      attempt.catch(function (error) {
        // Other rejections are a paused background tab or a failed load, both handled below
        if (error.name === 'NotAllowedError') useAnimatedImage();
      });
    }

    function videoIsMoving() {
      settled = true;
      clearInterval(timer);
      removeFirstFrame();
    }

    // The clip's very first frame is black, so keep the picture until playback is past it.
    // timeupdate can lag by 250ms, which looks like a pause, so watch the actual frames where supported.
    video.addEventListener('timeupdate', function () {
      if (video.currentTime >= 0.03) videoIsMoving();
    });
    if (video.requestVideoFrameCallback) {
      video.requestVideoFrameCallback(function onFrame(now, frame) {
        if (frame.mediaTime > 0) videoIsMoving();
        else video.requestVideoFrameCallback(onFrame);
      });
    }

    // Load failures fire on the last source; failures while decoding fire on the video
    sources[sources.length - 1].addEventListener('error', useAnimatedImage);
    video.addEventListener('error', useAnimatedImage);

    ['progress', 'loadedmetadata', 'canplay'].forEach(function (name) {
      video.addEventListener(name, function () { lastActivity = Date.now(); });
    });

    document.addEventListener('visibilitychange', function () {
      lastActivity = Date.now();
      if (!document.hidden && video.parentNode && video.paused && !video.ended) play();
    });

    timer = setInterval(function () {
      if (document.hidden) lastActivity = Date.now();
      else if (Date.now() - lastActivity >= WAIT_MS) useAnimatedImage();
    }, 500);

    logo.classList.add('is-animated');
    // preload="none" in the markup avoids needless downloads, but Safari can stall if it is still set when play() runs
    video.preload = 'auto';
    play();
  }

  return { start: start };
})();
