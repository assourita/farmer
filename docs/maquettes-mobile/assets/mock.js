/** Shell interactif : menu → sidebar, notifs, profil */
(function () {
  function qs(sel, root) {
    return (root || document).querySelector(sel);
  }

  function closeSidebar() {
    qs(".sidebar")?.classList.remove("open");
    qs(".backdrop")?.classList.remove("open");
  }

  function openSidebar() {
    qs(".sidebar")?.classList.add("open");
    qs(".backdrop")?.classList.add("open");
  }

  document.addEventListener("click", function (e) {
    const t = e.target.closest("[data-action]");
    if (!t) return;
    const action = t.getAttribute("data-action");
    if (action === "open-menu") openSidebar();
    if (action === "close-menu") closeSidebar();
    if (action === "notif") {
      window.location.href = t.getAttribute("href") || "SH-08-notifications.html";
    }
    if (action === "profil") {
      window.location.href = t.getAttribute("href") || "SH-09-profil.html";
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeSidebar();
  });
})();
