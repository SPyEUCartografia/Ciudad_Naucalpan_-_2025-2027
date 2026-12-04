/*
 * Control.ResetView.js
 * Control de Leaflet para regresar el mapa a su vista inicial.
 *
 * Uso:
 *   L.control.resetView({
 *     latlng: [19.4326, -99.1332],
 *     zoom: 10
 *   }).addTo(map);
 *
 * Si no se indican latlng y zoom, el control guarda automáticamente
 * el centro y el nivel de zoom que tenga el mapa al agregarse.
 */
(function (factory) {
    if (typeof define === "function" && define.amd) {
        define(["leaflet"], factory);
    } else if (typeof module === "object" && module.exports) {
        module.exports = factory(require("leaflet"));
    } else if (typeof window !== "undefined" && window.L) {
        factory(window.L);
    }
})(function (L) {
    "use strict";

    if (!L) {
        throw new Error("Control.ResetView requiere que Leaflet esté cargado.");
    }

    L.Control.ResetView = L.Control.extend({
        options: {
            position: "topleft",
            title: "Restablecer vista",
            latlng: null,
            zoom: null
        },

        initialize: function (options) {
            L.setOptions(this, options);
        },

        onAdd: function (map) {
            this._map = map;

            // Si no se especifica una vista, utiliza la vista actual del mapa.
            this._initialLatLng = this.options.latlng
                ? L.latLng(this.options.latlng)
                : map.getCenter();

            this._initialZoom =
                this.options.zoom !== null && this.options.zoom !== undefined
                    ? this.options.zoom
                    : map.getZoom();

            this._container = L.DomUtil.create(
                "div",
                "leaflet-control-resetview leaflet-bar"
            );

            this._button = L.DomUtil.create(
                "a",
                "leaflet-control-resetview-button",
                this._container
            );

            this._button.href = "#";
            this._button.title = this.options.title;
            this._button.setAttribute("role", "button");
            this._button.setAttribute("aria-label", this.options.title);
            this._button.setAttribute("aria-controls", map.getContainer().id || "");

            L.DomEvent.on(this._button, "click", this._onButtonClick, this);
            L.DomEvent.disableClickPropagation(this._container);
            L.DomEvent.disableScrollPropagation(this._container);

            return this._container;
        },

        onRemove: function () {
            if (this._button) {
                L.DomEvent.off(this._button, "click", this._onButtonClick, this);
            }

            this._map = null;
        },

        _onButtonClick: function (event) {
            L.DomEvent.preventDefault(event);
            this.resetView();
        },

        // Regresa el mapa al centro y zoom guardados.
        resetView: function () {
            if (!this._map) {
                return this;
            }

            this._map.setView(this._initialLatLng, this._initialZoom);
            return this;
        },

        // Permite cambiar la vista que se utilizará al restablecer.
        setResetView: function (latlng, zoom) {
            if (latlng) {
                this._initialLatLng = L.latLng(latlng);
            }

            if (zoom !== null && zoom !== undefined) {
                this._initialZoom = zoom;
            }

            return this;
        }
    });

    L.control.resetView = function (options) {
        return new L.Control.ResetView(options);
    };

    return L.Control.ResetView;
});
