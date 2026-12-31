// game-shell.js — what game.html shows around the game: a loading screen until the game draws its own, and a way out if it
// can't start. It never touches the game once its own splash (#boot) has gone.
(function () {
  var booted = false, failed = false;
  var home = location.hash === "#wartles" ? "wartles/" : "./";
  function $(id) { return document.getElementById(id); }
  function starting() { return !booted && !failed; }

  function say(title, text) {
    var shell = $("page-shell");
    if (!shell) {
      shell = document.createElement("div");
      shell.id = "page-shell";
      shell.innerHTML = '<p id="page-shell-t"></p><p id="page-shell-p"></p><p id="page-shell-ways"><a class="page-shell-btn" href="">Try again</a> <a href="./">Back to CLI Tortoises</a></p>';
      document.body.appendChild(shell);
    }
    shell.className = "stuck";
    shell.setAttribute("role", "alert");
    $("page-shell-t").textContent = title;
    $("page-shell-p").textContent = text;
    $("page-shell-ways").hidden = false;
    $("page-shell-ways").firstElementChild.setAttribute("href", location.href);
    $("page-shell-ways").firstElementChild.addEventListener("click", function (e) { e.preventDefault(); location.reload(); });
    $("page-shell-ways").lastElementChild.setAttribute("href", home);
  }
  function fail(title, text) {
    if (!starting() || document.querySelector(".gfxmsg.on")) return;
    failed = true;
    say(title, text);
  }

  // a script of the game's that never arrived, or an error that leaves the splash up for good
  window.addEventListener("error", function (e) {
    if (!starting()) return;
    var t = e.target;
    if (t && t.tagName === "SCRIPT" && /\/assets\//.test(t.src || "")) {
      fail("The game didn't download", "Part of it didn't arrive. Check your connection, then try again. Your save is safe in this browser.");
    } else if (e.error) {
      setTimeout(function () { fail("The game hasn't started", "Something went wrong while it was loading. Try again, or try another browser. Your save is safe in this browser."); }, 20000);
    }
  }, true);

  function watch() {
    var seen = false;
    function look() {
      var boot = $("boot"), msg = document.querySelector(".gfxmsg.on");
      if (boot && !seen) { seen = true; var s = $("page-shell"); if (s && !failed) s.remove(); }
      // the game's own "no 3D graphics" card: read it out, and give it a way back
      if (boot && msg && !msg.querySelector("a")) {
        msg.setAttribute("role", "alert");
        msg.insertAdjacentHTML("beforeend", '<a class="btn" href="' + home + '">Back to CLI Tortoises</a>');
      }
      if (seen && !boot) {
        booted = true; ob.disconnect();
        var up = $("page-shell"); if (up) up.remove();
      }
    }
    var ob = new MutationObserver(look);
    ob.observe(document.body, { childList: true });
    look();
    setTimeout(function () {
      if (starting() && $("page-shell")) $("page-shell-p").textContent = "Still loading. The first visit downloads the whole game, so a slow connection can take a minute or two.";
    }, 10000);
  }
  if (document.body) watch(); else document.addEventListener("DOMContentLoaded", watch);
})();
