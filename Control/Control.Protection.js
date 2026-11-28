/* =========================================================
   CONTROL DE PROTECCIÓN BÁSICA
   Proyecto: Plantilla
   Autor: MR_URBANIST_MX
   ========================================================= */

// Deshabilitar menú contextual del clic derecho.
document.addEventListener("contextmenu", function (event) {
    event.preventDefault();
});

// Evitar arrastrar imágenes y elementos gráficos.
document.addEventListener("dragstart", function (event) {
    event.preventDefault();
});