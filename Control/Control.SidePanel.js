/*
 * Control.SidePanel.js
 * Control de panel lateral para Leaflet.
 *
 * Adaptado para el geovisor Plantilla.
 * Mantiene la estructura HTML y las clases CSS del index.html.
 *
 * Uso:
 * L.control.sidepanel("mySidepanelLeft", {
 *     tabsPosition: "left",
 *     darkMode: true,
 *     startTab: "tab-1"
 * }).addTo(map);
 */

(function (L) {
    "use strict";

    // Comprueba que Leaflet esté disponible antes de registrar el control.
    if (!L || !L.Control || !L.DomUtil || !L.DomEvent) {
        throw new Error(
            "Control.SidePanel necesita que Leaflet se haya cargado previamente."
        );
    }

    /**
     * Control SidePanel.
     *
     * El panel ya existe en el HTML; por eso addTo() lo configura
     * directamente en lugar de crear un control dentro de las esquinas del mapa.
     */
    L.Control.SidePanel = L.Control.extend({

        includes: L.Evented.prototype,

        options: {
            panelPosition: "left",
            hasTabs: true,
            tabsPosition: "top",
            darkMode: false,
            pushControls: false,
            startTab: 1
        },

        /**
         * Prepara las opciones y localiza el elemento HTML del panel.
         */
        initialize: function (panelId, options) {
            this._panelId = panelId;
            this._panel = L.DomUtil.get(panelId);

            L.setOptions(this, options);

            if (!this._panel) {
                throw new Error(
                    'No se encontró el panel lateral con id "' + panelId + '".'
                );
            }

            if (["left", "right"].indexOf(this.options.panelPosition) === -1) {
                throw new Error(
                    'panelPosition debe ser "left" o "right".'
                );
            }

            if (["top", "bottom", "left", "right"].indexOf(this.options.tabsPosition) === -1) {
                throw new Error(
                    'tabsPosition debe ser "top", "bottom", "left" o "right".'
                );
            }

            this._isOpen = L.DomUtil.hasClass(this._panel, "opened");
            this._events = [];
        },

        /**
         * Configura el panel al incorporarlo al mapa.
         * Devuelve this para permitir el encadenamiento con .addTo(map).
         */
        addTo: function (map) {
            this._map = map;

            L.DomUtil.addClass(
                this._panel,
                "sidepanel-" + this.options.panelPosition
            );

            L.DomUtil.addClass(
                this._panel,
                "tabs-" + this.options.tabsPosition
            );

            if (this.options.darkMode) {
                L.DomUtil.addClass(this._panel, "sidepanel-dark");
            } else {
                L.DomUtil.removeClass(this._panel, "sidepanel-dark");
            }

            // Evita que los gestos dentro del panel muevan el mapa.
            L.DomEvent.disableScrollPropagation(this._panel);
            L.DomEvent.disableClickPropagation(this._panel);

            this._panel.setAttribute("aria-hidden", String(!this._isOpen));

            if (this.options.hasTabs) {
                this._initializeTabs();
            }

            this._initializeToggleButton();

            return this;
        },

        /**
         * Obtiene las pestañas y sus paneles de contenido.
         */
        _getTabs: function () {
            return Array.prototype.slice.call(
                this._panel.querySelectorAll("a.sidebar-tab-link")
            );
        },

        _getTabContents: function () {
            return Array.prototype.slice.call(
                this._panel.querySelectorAll(".sidepanel-tab-content")
            );
        },

        /**
         * Activa una pestaña por su número o por su identificador.
         *
         * Ejemplos:
         * startTab: 1
         * startTab: "tab-1"
         */
        _initializeTabs: function () {
            var tabs = this._getTabs();
            var contents = this._getTabContents();
            var self = this;

            if (!tabs.length || !contents.length) {
                console.warn(
                    "SidePanel: no se encontraron pestañas o contenidos en el panel."
                );
                return;
            }

            // Configura atributos de accesibilidad de las pestañas.
            tabs.forEach(function (tab, index) {
                var tabId = tab.getAttribute("data-tab-link");

                tab.setAttribute("role", "tab");
                tab.setAttribute("aria-selected", "false");
                tab.setAttribute("tabindex", "-1");

                if (!tabId) {
                    tab.setAttribute("aria-label", "Pestaña " + (index + 1));
                }
            });

            contents.forEach(function (content) {
                content.setAttribute("role", "tabpanel");
                content.setAttribute("aria-hidden", "true");
            });

            // Selecciona la pestaña inicial.
            var initialTab = this._findInitialTab(tabs);

            if (initialTab) {
                this._activateTab(initialTab, false);
            } else {
                this._activateTab(tabs[0], false);
            }

            // Registra los eventos de clic.
            tabs.forEach(function (tab) {
                L.DomEvent.on(tab, "click", function (event) {
                    L.DomEvent.preventDefault(event);
                    self._activateTab(tab, true);
                });
            });
        },

        /**
         * Busca la pestaña inicial indicada en las opciones.
         */
        _findInitialTab: function (tabs) {
            var startTab = this.options.startTab;

            if (typeof startTab === "number") {
                return tabs[startTab - 1] || null;
            }

            if (typeof startTab === "string") {
                return tabs.find(function (tab) {
                    return tab.getAttribute("data-tab-link") === startTab;
                }) || null;
            }

            return null;
        },

        /**
         * Activa una pestaña y muestra únicamente su contenido asociado.
         */
        _activateTab: function (selectedTab, fireEvent) {
            var tabs = this._getTabs();
            var contents = this._getTabContents();
            var selectedId = selectedTab.getAttribute("data-tab-link");
            var selectedContent = null;

            if (!selectedId) {
                console.warn(
                    "SidePanel: la pestaña seleccionada no tiene data-tab-link."
                );
                return;
            }

            selectedContent = contents.find(function (content) {
                return content.getAttribute("data-tab-content") === selectedId;
            });

            if (!selectedContent) {
                console.warn(
                    'SidePanel: no existe contenido para la pestaña "' +
                    selectedId + '".'
                );
                return;
            }

            tabs.forEach(function (tab) {
                var isActive = tab === selectedTab;

                if (isActive) {
                    L.DomUtil.addClass(tab, "active");
                } else {
                    L.DomUtil.removeClass(tab, "active");
                }
                tab.setAttribute("aria-selected", String(isActive));
                tab.setAttribute("tabindex", isActive ? "0" : "-1");
            });

            contents.forEach(function (content) {
                var isActive = content === selectedContent;

                if (isActive) {
                    L.DomUtil.addClass(content, "active");
                } else {
                    L.DomUtil.removeClass(content, "active");
                }
                content.setAttribute("aria-hidden", String(!isActive));
            });

            if (fireEvent) {
                this.fire("tabchange", {
                    tab: selectedId,
                    element: selectedTab
                });
            }
        },

        /**
         * Localiza y configura el botón que abre/cierra el panel.
         */
        _initializeToggleButton: function () {
            var container = this._panel.querySelector(
                ".sidepanel-toggle-container"
            );

            if (!container) {
                console.warn(
                    "SidePanel: no se encontró .sidepanel-toggle-container."
                );
                return;
            }

            var button = container.querySelector(
                ".sidepanel-toggle-button"
            );

            if (!button) {
                console.warn(
                    "SidePanel: no se encontró .sidepanel-toggle-button."
                );
                return;
            }

            this._toggleButton = button;

            button.setAttribute("type", "button");
            button.setAttribute("aria-controls", this._panelId);
            button.setAttribute("aria-expanded", String(this._isOpen));
            button.setAttribute(
                "aria-label",
                this._isOpen ? "Cerrar panel lateral" : "Abrir panel lateral"
            );

            L.DomEvent.on(
                button,
                "click",
                this._togglePanel,
                this
            );
        },

        /**
         * Cambia el estado visible del panel.
         */
        _togglePanel: function (event) {
            L.DomEvent.preventDefault(event);

            this._setPanelState(!this._isOpen);
        },

        /**
         * Aplica el estado abierto/cerrado y actualiza accesibilidad.
         */
        _setPanelState: function (open) {
            var panel = this._panel;
            var position = this.options.panelPosition;
            var controlsContainer;

            this._isOpen = Boolean(open);

            L.DomUtil.removeClass(panel, "opened");
            L.DomUtil.removeClass(panel, "closed");
            L.DomUtil.addClass(panel, this._isOpen ? "opened" : "closed");

            panel.setAttribute("aria-hidden", String(!this._isOpen));

            if (this._toggleButton) {
                this._toggleButton.setAttribute(
                    "aria-expanded",
                    String(this._isOpen)
                );

                this._toggleButton.setAttribute(
                    "aria-label",
                    this._isOpen ? "Cerrar panel lateral" : "Abrir panel lateral"
                );
            }

            // Desplaza los controles Leaflet solo cuando se solicita.
            if (this.options.pushControls && this._map) {
                controlsContainer = this._map.getContainer().querySelector(
                    ".leaflet-control-container"
                );

                if (controlsContainer) {
                    L.DomUtil.addClass(
                        controlsContainer,
                        "leaflet-anim-control-container"
                    );

                    L.DomUtil.removeClass(
                        controlsContainer,
                        position + (this._isOpen ? "-closed" : "-opened")
                    );

                    L.DomUtil.addClass(
                        controlsContainer,
                        position + (this._isOpen ? "-opened" : "-closed")
                    );
                }
            }

            this.fire(this._isOpen ? "opened" : "closed");
        },

        /**
         * Abre el panel desde otro script.
         */
        open: function () {
            this._setPanelState(true);
            return this;
        },

        /**
         * Cierra el panel desde otro script.
         */
        close: function () {
            this._setPanelState(false);
            return this;
        },

        /**
         * Alterna el estado del panel desde otro script.
         */
        toggle: function () {
            this._setPanelState(!this._isOpen);
            return this;
        },

        /**
         * Activa una pestaña desde otro script.
         *
         * Puede recibir el identificador "tab-1" o el número 1.
         */
        selectTab: function (tabReference) {
            var tabs = this._getTabs();
            var tab = null;

            if (typeof tabReference === "number") {
                tab = tabs[tabReference - 1] || null;
            } else {
                tab = tabs.find(function (item) {
                    return item.getAttribute("data-tab-link") === tabReference;
                }) || null;
            }

            if (tab) {
                this._activateTab(tab, true);
            }

            return this;
        }
    });

    /**
     * Función abreviada para crear el panel:
     * L.control.sidepanel("mySidepanelLeft", opciones).addTo(map);
     */
    L.control.sidepanel = function (panelId, options) {
        return new L.Control.SidePanel(panelId, options);
    };

})(window.L);
