/*
 * Control.Search.js
 * Control de búsqueda para mapas Leaflet.
 *
 * Permite buscar ubicaciones en:
 *   1. Una capa de Leaflet (layer).
 *   2. Un arreglo de datos local (sourceData).
 *   3. Un servicio web que devuelve JSON (url).
 *
 * Uso básico:
 *   const buscador = L.control.search({
 *     layer: miCapa,
 *     propertyName: "nombre",
 *     propertyLoc: ["latitud", "longitud"],
 *     textPlaceholder: "Buscar lugar..."
 *   }).addTo(map);
 *
 * También se puede buscar dentro de una capa GeoJSON:
 *   L.control.search({
 *     layer: capaGeoJSON,
 *     propertyName: "NOMBRE",
 *     propertyLoc: ["lat", "lon"]
 *   }).addTo(map);
 *
 * Se conserva la API principal del complemento Leaflet.Search de
 * Stefano Cudini: L.control.search(), search:locationfound,
 * search:expanded, search:collapsed y search:cancel.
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
    throw new Error("Control.Search necesita que Leaflet se cargue primero.");
  }

  const SearchControl = L.Control.extend({
    includes: L.Evented ? L.Evented.prototype : L.Mixin.Events,

    options: {
      // Fuente de información: layer, sourceData o url.
      url: "",
      layer: null,
      sourceData: null,
      jsonpParam: null,

      // Propiedades que contienen el nombre y las coordenadas.
      propertyLoc: "loc",
      propertyName: "title",

      // Funciones opcionales para adaptar los datos.
      formatData: null,
      filterData: null,
      moveToLocation: null,
      buildTip: null,

      // Si se indica un contenedor HTML, el buscador se coloca allí.
      container: "",

      // Configuración de búsqueda.
      zoom: null,
      minLength: 1,
      initial: true,
      casesensitive: false,
      autoType: true,
      delayType: 400,
      tooltipLimit: -1,
      tipAutoSubmit: true,
      firstTipSubmit: false,
      autoResize: true,

      // Apariencia y comportamiento.
      collapsed: true,
      autoCollapse: false,
      autoCollapseTime: 1200,
      textErr: "No se encontró la ubicación",
      textCancel: "Limpiar búsqueda",
      textPlaceholder: "Buscar...",
      hideMarkerOnCollapse: false,
      position: "topleft",

      // Marcador que señala el resultado encontrado.
      marker: {
        icon: false,
        animate: true,
        circle: {
          radius: 10,
          weight: 3,
          color: "#c61a09",
          stroke: true,
          fill: false
        }
      }
    },

    initialize: function (options) {
      L.setOptions(this, options || {});

      this._inputMinSize = this.options.textPlaceholder
        ? this.options.textPlaceholder.length
        : 10;

      this._layer = this.options.layer || new L.LayerGroup();
      this._filterData = this.options.filterData || this._defaultFilterData;
      this._formatData = this.options.formatData || this._defaultFormatData;
      this._moveToLocation = this.options.moveToLocation || this._defaultMoveToLocation;

      this._autoTypeTmp = this.options.autoType;
      this._countertips = 0;
      this._recordsCache = {};
      this._currentRequest = null;
      this._timers = {};
    },

    onAdd: function (map) {
      this._map = map;
      this._container = L.DomUtil.create("div", "leaflet-control-search");

      this._input = this._createInput();
      this._tooltip = this._createTooltip();
      this._cancel = this._createCancel();
      this._button = this._createButton();
      this._alert = this._createAlert();

      if (this.options.collapsed === false) {
        this.expand(false);
      }

      this._createSearchMarker();
      this.setLayer(this._layer);

      map.on("resize", this._handleAutoresize, this);
      this._handleAutoresize();

      return this._container;
    },

    onRemove: function (map) {
      this._clearTimers();
      this._abortCurrentRequest();

      map.off("resize", this._handleAutoresize, this);
      map.off("dragstart click", this.collapse, this);

      if (this._markerSearch && map.hasLayer(this._markerSearch)) {
        map.removeLayer(this._markerSearch);
      }

      this._recordsCache = {};
      this._map = null;
    },

    // Permite colocar el control dentro de un elemento HTML específico.
    addTo: function (map) {
      if (!this.options.container) {
        L.Control.prototype.addTo.call(this, map);
        return this;
      }

      this._map = map;
      this._container = this.onAdd(map);
      this._wrapper = L.DomUtil.get(this.options.container);

      if (!this._wrapper) {
        throw new Error(
          "No existe el contenedor indicado en la opción 'container'."
        );
      }

      this._wrapper.style.position = "relative";
      this._wrapper.appendChild(this._container);
      return this;
    },

    // -----------------------------------------------------------------
    // Creación de los elementos visuales
    // -----------------------------------------------------------------

    _createInput: function () {
      const label = L.DomUtil.create(
        "label",
        "search-input-label",
        this._container
      );

      const input = L.DomUtil.create(
        "input",
        "search-input",
        this._container
      );

      input.type = "search";
      input.size = this._inputMinSize;
      input.value = "";
      input.autocomplete = "off";
      input.autocorrect = "off";
      input.autocapitalize = "off";
      input.placeholder = this.options.textPlaceholder;
      input.style.display = "none";
      input.setAttribute("role", "searchbox");
      input.setAttribute("aria-label", this.options.textPlaceholder);
      input.id = "leaflet-search-" + L.Util.stamp(this);

      label.htmlFor = input.id;
      label.textContent = this.options.textPlaceholder;
      label.style.display = "none";

      L.DomEvent.disableClickPropagation(input);
      L.DomEvent.on(input, "input", this._handleInput, this);
      L.DomEvent.on(input, "keydown", this._handleKeydown, this);
      L.DomEvent.on(input, "paste", this._handlePaste, this);
      L.DomEvent.on(input, "blur", this.collapseDelayed, this);
      L.DomEvent.on(input, "focus", this.collapseDelayedStop, this);

      return input;
    },

    _createTooltip: function () {
      const tooltip = L.DomUtil.create(
        "ul",
        "search-tooltip",
        this._container
      );

      tooltip.style.display = "none";
      tooltip.setAttribute("role", "listbox");

      L.DomEvent.disableClickPropagation(tooltip);
      L.DomEvent.on(tooltip, "wheel", L.DomEvent.stopPropagation);
      L.DomEvent.on(tooltip, "mouseover", this.collapseDelayedStop, this);

      return tooltip;
    },

    _createCancel: function () {
      const cancel = L.DomUtil.create(
        "a",
        "search-cancel",
        this._container
      );

      cancel.href = "#";
      cancel.title = this.options.textCancel;
      cancel.setAttribute("aria-label", this.options.textCancel);
      cancel.style.display = "none";
      cancel.innerHTML = "<span>×</span>";

      L.DomEvent.on(cancel, "click", L.DomEvent.stop);
      L.DomEvent.on(cancel, "click", this.cancel, this);

      return cancel;
    },

    _createButton: function () {
      const button = L.DomUtil.create(
        "a",
        "search-button",
        this._container
      );

      button.href = "#";
      button.title = this.options.textPlaceholder;
      button.setAttribute("aria-label", this.options.textPlaceholder);

      L.DomEvent.on(button, "click", L.DomEvent.stop);
      L.DomEvent.on(button, "click", this._handleSubmit, this);
      L.DomEvent.on(button, "focus", this.collapseDelayedStop, this);
      L.DomEvent.on(button, "blur", this.collapseDelayed, this);

      return button;
    },

    _createAlert: function () {
      const alert = L.DomUtil.create(
        "div",
        "search-alert",
        this._container
      );

      alert.style.display = "none";
      alert.setAttribute("role", "status");
      alert.setAttribute("aria-live", "polite");

      L.DomEvent.on(alert, "click", L.DomEvent.stop);
      L.DomEvent.on(alert, "click", this.hideAlert, this);

      return alert;
    },

    _createSearchMarker: function () {
      const markerOption = this.options.marker;

      if (!markerOption) {
        return;
      }

      if (
        markerOption instanceof L.Marker ||
        markerOption instanceof L.CircleMarker
      ) {
        this._markerSearch = markerOption;
      } else if (this._isObject(markerOption)) {
        this._markerSearch = new SearchMarker([0, 0], markerOption);
      }

      if (this._markerSearch) {
        this._markerSearch._isMarkerSearch = true;
      }
    },

    // -----------------------------------------------------------------
    // Apertura, cierre y limpieza del buscador
    // -----------------------------------------------------------------

    expand: function (focusInput) {
      const shouldFocus = focusInput !== false;

      this._input.style.display = "block";
      L.DomUtil.addClass(this._container, "search-exp");

      if (shouldFocus) {
        this._input.focus();
        this._map.on("dragstart click", this.collapse, this);
      }

      this.fire("search:expanded");
      return this;
    },

    collapse: function () {
      this._hideTooltip();
      this.cancel();
      this.hideAlert();
      this._input.blur();

      if (this.options.collapsed) {
        this._input.style.display = "none";
        this._cancel.style.display = "none";
        L.DomUtil.removeClass(this._container, "search-exp");

        if (
          this.options.hideMarkerOnCollapse &&
          this._markerSearch &&
          this._map.hasLayer(this._markerSearch)
        ) {
          this._map.removeLayer(this._markerSearch);
        }

        this._map.off("dragstart click", this.collapse, this);
      }

      this.fire("search:collapsed");
      return this;
    },

    cancel: function () {
      this._input.value = "";
      this._input.size = this._inputMinSize;
      this._cancel.style.display = "none";

      this._hideTooltip();
      this.hideAlert();
      this._abortCurrentRequest();

      this.fire("search:cancel");
      return this;
    },

    collapseDelayed: function () {
      if (!this.options.autoCollapse) {
        return this;
      }

      this.collapseDelayedStop();

      this._timers.collapse = window.setTimeout(
        this.collapse.bind(this),
        this.options.autoCollapseTime
      );

      return this;
    },

    collapseDelayedStop: function () {
      if (this._timers.collapse) {
        window.clearTimeout(this._timers.collapse);
        this._timers.collapse = null;
      }

      return this;
    },

    _clearTimers: function () {
      Object.keys(this._timers).forEach((key) => {
        window.clearTimeout(this._timers[key]);
      });
      this._timers = {};
    },

    showAlert: function (message) {
      this._alert.textContent = message || this.options.textErr;
      this._alert.style.display = "block";

      if (this._timers.alert) {
        window.clearTimeout(this._timers.alert);
      }

      this._timers.alert = window.setTimeout(
        this.hideAlert.bind(this),
        this.options.autoCollapseTime
      );

      return this;
    },

    hideAlert: function () {
      this._alert.style.display = "none";
      return this;
    },

    // -----------------------------------------------------------------
    // Entrada de texto y navegación por sugerencias
    // -----------------------------------------------------------------

    _handleInput: function () {
      const text = this._input.value.trim();

      this._cancel.style.display = text ? "block" : "none";
      this._handleAutoresize();

      if (text.length < this.options.minLength) {
        this._hideTooltip();
        return;
      }

      if (this._timers.search) {
        window.clearTimeout(this._timers.search);
      }

      this._timers.search = window.setTimeout(
        this._fillRecordsCache.bind(this),
        this.options.delayType
      );
    },

    _handlePaste: function () {
      window.setTimeout(this._handleInput.bind(this), 0);
    },

    _handleKeydown: function (event) {
      switch (event.key) {
        case "Escape":
          this.collapse();
          break;

        case "Enter":
          event.preventDefault();

          if (
            this._countertips === 1 ||
            (this.options.firstTipSubmit && this._countertips > 0)
          ) {
            if (this._tooltip.currentSelection === -1) {
              this._handleArrowSelect(1);
            }
          }

          this._handleSubmit();
          break;

        case "ArrowUp":
          event.preventDefault();
          this._handleArrowSelect(-1);
          break;

        case "ArrowDown":
          event.preventDefault();
          this._handleArrowSelect(1);
          break;

        default:
          break;
      }
    },

    searchText: function (text) {
      this._input.value = text || "";
      this.expand(false);
      this._autoTypeTmp = false;
      this._handleInput();
      return this;
    },

    _handleArrowSelect: function (direction) {
      const suggestions = Array.from(this._tooltip.children);

      if (!suggestions.length) {
        return;
      }

      suggestions.forEach((item) => {
        L.DomUtil.removeClass(item, "search-tip-select");
      });

      let selected = this._tooltip.currentSelection + direction;

      if (selected < 0) {
        selected = -1;
      } else if (selected >= suggestions.length) {
        selected = suggestions.length - 1;
      }

      this._tooltip.currentSelection = selected;

      if (selected === -1) {
        return;
      }

      const item = suggestions[selected];
      L.DomUtil.addClass(item, "search-tip-select");
      this._input.value = item._text;

      item.scrollIntoView({
        block: "nearest"
      });
    },

    _handleAutoresize: function () {
      if (!this._map || !this._input) {
        return;
      }

      const availableWidth = Math.max(
        80,
        this._map.getContainer().clientWidth - 90
      );

      this._input.style.maxWidth = availableWidth + "px";

      if (this.options.autoResize) {
        this._input.size = Math.max(
          this._inputMinSize,
          this._input.value.length
        );
      }
    },

    // -----------------------------------------------------------------
    // Obtención, formato y filtrado de resultados
    // -----------------------------------------------------------------

    _fillRecordsCache: function () {
      const searchText = this._input.value.trim();

      if (searchText.length < this.options.minLength) {
        this._hideTooltip();
        return;
      }

      this._abortCurrentRequest();
      L.DomUtil.addClass(this._container, "search-load");

      // Opción 1: buscar directamente en una capa de Leaflet.
      if (this.options.layer) {
        this._recordsCache = this._recordsFromLayer();
        const results = this._filterData(
          searchText,
          this._recordsCache
        );

        this.showTooltip(results);
        L.DomUtil.removeClass(this._container, "search-load");
        return;
      }

      // Opción 2: utilizar una fuente de datos local o remota.
      if (typeof this.options.sourceData === "function") {
        this._currentRequest = this.options.sourceData.call(
          this,
          searchText,
          this._showRemoteResults.bind(this, searchText)
        );
        return;
      }

      if (this.options.sourceData) {
        this._recordsCache = this._formatData.call(
          this,
          this,
          this.options.sourceData
        );

        this.showTooltip(
          this._filterData(searchText, this._recordsCache)
        );

        L.DomUtil.removeClass(this._container, "search-load");
        return;
      }

      if (this.options.url) {
        if (this.options.jsonpParam) {
          this._recordsFromJsonp(
            searchText,
            this._showRemoteResults.bind(this, searchText)
          );
        } else {
          this._recordsFromAjax(
            searchText,
            this._showRemoteResults.bind(this, searchText)
          );
        }
        return;
      }

      L.DomUtil.removeClass(this._container, "search-load");
      this.showTooltip({});
    },

    _showRemoteResults: function (searchText, data) {
      // Ignora respuestas si el usuario ya escribió otra búsqueda.
      if (searchText !== this._input.value.trim()) {
        return;
      }

      try {
        this._recordsCache = this._formatData(data);
        const results = this.options.sourceData
          ? this._filterData(searchText, this._recordsCache)
          : this._recordsCache;

        this.showTooltip(results);
      } catch (error) {
        console.error("No fue posible procesar los resultados:", error);
        this.showAlert("No fue posible leer los resultados de búsqueda.");
      } finally {
        L.DomUtil.removeClass(this._container, "search-load");
      }
    },

    _recordsFromAjax: function (text, callback) {
      const request = new XMLHttpRequest();
      const url = L.Util.template(this._getUrl(text), { s: text });

      request.open("GET", url, true);
      request.onload = function () {
        if (request.status >= 200 && request.status < 300) {
          try {
            callback(JSON.parse(request.responseText));
          } catch (error) {
            console.error("Respuesta de búsqueda no válida:", error);
            this.showAlert("El servicio devolvió datos no válidos.");
            L.DomUtil.removeClass(this._container, "search-load");
          }
        } else {
          this.showAlert("No se pudo consultar el servicio de búsqueda.");
          L.DomUtil.removeClass(this._container, "search-load");
        }
      }.bind(this);

      request.onerror = function () {
        this.showAlert("Ocurrió un error al conectar con el servicio.");
        L.DomUtil.removeClass(this._container, "search-load");
      }.bind(this);

      request.send();
      this._currentRequest = request;
    },

    _recordsFromJsonp: function (text, callback) {
      const callbackName =
        "leafletSearchCallback" + L.Util.stamp(this) + Date.now();

      const script = L.DomUtil.create(
        "script",
        "leaflet-search-jsonp",
        document.body
      );

      const url = this._getUrl(text);
      const separator = url.indexOf("?") === -1 ? "?" : "&";

      window[callbackName] = function (data) {
        callback(data);
        delete window[callbackName];

        if (script.parentNode) {
          script.parentNode.removeChild(script);
        }
      };

      script.onerror = function () {
        this.showAlert("No fue posible consultar el servicio de búsqueda.");
        L.DomUtil.removeClass(this._container, "search-load");
        delete window[callbackName];

        if (script.parentNode) {
          script.parentNode.removeChild(script);
        }
      }.bind(this);

      script.src =
        url +
        separator +
        encodeURIComponent(this.options.jsonpParam) +
        "=" +
        encodeURIComponent(callbackName);

      this._currentRequest = {
        abort: function () {
          delete window[callbackName];
          if (script.parentNode) {
            script.parentNode.removeChild(script);
          }
        }
      };
    },

    _abortCurrentRequest: function () {
      if (this._currentRequest && this._currentRequest.abort) {
        this._currentRequest.abort();
      }

      this._currentRequest = null;
    },

    _getUrl: function (text) {
      return typeof this.options.url === "function"
        ? this.options.url(text)
        : this.options.url;
    },

    _defaultFilterData: function (text, records) {
      const filtered = {};
      const safeText = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const prefix = this.options.initial ? "^" : "";
      const flags = this.options.casesensitive ? "" : "i";
      const expression = new RegExp(prefix + safeText, flags);

      Object.keys(records || {}).forEach((name) => {
        if (expression.test(name)) {
          filtered[name] = records[name];
        }
      });

      return filtered;
    },

    _defaultFormatData: function (control, data) {
      // Admite la firma histórica (control, datos) del complemento original.
      // También permite invocarse directamente con solo el arreglo de datos.
      if (data === undefined) {
        data = control;
      }

      const formatted = {};
      const locationProperty = this.options.propertyLoc;
      const nameProperty = this.options.propertyName;

      (data || []).forEach((item) => {
        const name = this._getPath(item, nameProperty);
        let location;

        if (Array.isArray(locationProperty)) {
          location = L.latLng(
            this._getPath(item, locationProperty[0]),
            this._getPath(item, locationProperty[1])
          );
        } else {
          location = L.latLng(
            this._getPath(item, locationProperty)
          );
        }

        if (name && location) {
          formatted[name] = location;
        }
      });

      return formatted;
    },

    _getPath: function (object, property) {
      if (!object || !property) {
        return undefined;
      }

      return String(property)
        .split(".")
        .reduce((value, key) => {
          return value == null ? undefined : value[key];
        }, object);
    },

    _isObject: function (value) {
      return Object.prototype.toString.call(value) === "[object Object]";
    },

    // -----------------------------------------------------------------
    // Búsqueda dentro de capas Leaflet
    // -----------------------------------------------------------------

    setLayer: function (layer) {
      if (!layer) {
        return this;
      }

      if (this._layer && this._map && this._map.hasLayer(this._layer)) {
        this._map.removeLayer(this._layer);
      }

      this._layer = layer;

      if (this._map && !this._map.hasLayer(layer)) {
        layer.addTo(this._map);
      }

      return this;
    },

    _recordsFromLayer: function () {
      const records = {};

      this._layer.eachLayer((layer) => {
        this._searchInLayer(layer, records);
      });

      return records;
    },

    _searchInLayer: function (layer, records) {
      if (!layer || (this._markerSearch && layer === this._markerSearch)) {
        return;
      }

      if (layer instanceof L.LayerGroup) {
        layer.eachLayer((child) => {
          this._searchInLayer(child, records);
        });
        return;
      }

      const property = this.options.propertyName;
      const featureProperties =
        layer.feature && layer.feature.properties
          ? layer.feature.properties
          : {};

      const name =
        this._getPath(layer.options, property) ||
        this._getPath(featureProperties, property);

      if (!name) {
        return;
      }

      let location = null;

      if (typeof layer.getLatLng === "function") {
        location = layer.getLatLng();
      } else if (typeof layer.getBounds === "function") {
        location = layer.getBounds().getCenter();
      }

      if (location) {
        location.layer = layer;
        records[name] = location;
      }
    },

    // -----------------------------------------------------------------
    // Sugerencias y selección de una ubicación
    // -----------------------------------------------------------------

    showTooltip: function (records) {
      this._countertips = 0;
      this._tooltip.innerHTML = "";
      this._tooltip.currentSelection = -1;

      const names = Object.keys(records || {});
      const limit =
        this.options.tooltipLimit > 0
          ? this.options.tooltipLimit
          : names.length;

      names.slice(0, limit).forEach((name) => {
        this._tooltip.appendChild(
          this._createTip(name, records[name])
        );
        this._countertips++;
      });

      if (this._countertips > 0) {
        this._tooltip.style.display = "block";

        if (this._autoTypeTmp) {
          this._autoType();
        }

        this._autoTypeTmp = this.options.autoType;
      } else {
        this._hideTooltip();
      }

      this._tooltip.scrollTop = 0;
      return this._countertips;
    },

    _createTip: function (text, value) {
      let tip;

      if (this.options.buildTip) {
        tip = this.options.buildTip.call(this, text, value);

        if (typeof tip === "string") {
          const wrapper = L.DomUtil.create("div");
          wrapper.innerHTML = tip;
          tip = wrapper.firstElementChild;
        }
      } else {
        tip = L.DomUtil.create("li");
        tip.textContent = text;
      }

      if (!tip) {
        tip = L.DomUtil.create("li");
        tip.textContent = text;
      }

      L.DomUtil.addClass(tip, "search-tip");
      tip._text = text;
      tip.setAttribute("role", "option");

      if (this.options.tipAutoSubmit) {
        L.DomEvent.disableClickPropagation(tip);
        L.DomEvent.on(tip, "click", L.DomEvent.stop);
        L.DomEvent.on(
          tip,
          "click",
          function () {
            this._input.value = text;
            this._handleAutoresize();
            this._hideTooltip();
            this._handleSubmit();
          },
          this
        );
      }

      return tip;
    },

    _hideTooltip: function () {
      this._tooltip.style.display = "none";
      this._tooltip.innerHTML = "";
      this._countertips = 0;
      return 0;
    },

    _autoType: function () {
      const firstTip = this._tooltip.firstChild;
      const currentText = this._input.value;

      if (!firstTip || !firstTip._text.startsWith(currentText)) {
        return;
      }

      const cursorPosition = currentText.length;
      this._input.value = firstTip._text;
      this._handleAutoresize();

      if (this._input.setSelectionRange) {
        this._input.setSelectionRange(
          cursorPosition,
          this._input.value.length
        );
      }
    },

    _hideAutoType: function () {
      if (this._input.setSelectionRange) {
        const end = this._input.value.length;
        this._input.setSelectionRange(end, end);
      }
    },

    // -----------------------------------------------------------------
    // Centrar el mapa y comunicar el resultado
    // -----------------------------------------------------------------

    _handleSubmit: function () {
      this._hideAutoType();
      this.hideAlert();
      this._hideTooltip();

      if (this._input.style.display === "none") {
        this.expand();
        return;
      }

      const text = this._input.value.trim();

      if (!text) {
        this.collapse();
        return;
      }

      const location = this._recordsCache[text];

      if (!location) {
        this.showAlert();
        return;
      }

      this.showLocation(location, text);

      this.fire("search:locationfound", {
        latlng: location,
        text: text,
        layer: location.layer || null
      });
    },

    _defaultMoveToLocation: function (latlng) {
      if (this.options.zoom !== null && this.options.zoom !== undefined) {
        this._map.setView(latlng, this.options.zoom);
      } else {
        this._map.panTo(latlng);
      }
    },

    showLocation: function (latlng, title) {
      this._moveToLocation(latlng, title, this._map);

      if (this._markerSearch) {
        const updateMarker = function () {
          if (!this._map) {
            return;
          }

          this._markerSearch
            .addTo(this._map)
            .setLatLng(latlng);
        }.bind(this);

        this._map.once("moveend", updateMarker);
        this._map.once("zoomend", updateMarker);
      }

      if (this.options.autoCollapse) {
        this.collapse();
      }

      return this;
    }
  });

  // ---------------------------------------------------------------------
  // Marcador opcional para identificar el resultado en el mapa
  // ---------------------------------------------------------------------

  const SearchMarker = L.Marker.extend({
    options: {
      icon: false,
      animate: true,
      circle: {
        radius: 10,
        weight: 3,
        color: "#e03",
        stroke: true,
        fill: false
      }
    },

    initialize: function (latlng, options) {
      L.setOptions(this, options || {});

      if (this.options.icon === true) {
        this.options.icon = new L.Icon.Default();
      }

      L.Marker.prototype.initialize.call(this, latlng, this.options);

      if (this.options.circle && typeof this.options.circle === "object") {
        this._circleLocation = new L.CircleMarker(
          latlng,
          this.options.circle
        );
      }
    },

    onAdd: function (map) {
      L.Marker.prototype.onAdd.call(this, map);

      if (this._circleLocation) {
        map.addLayer(this._circleLocation);

        if (this.options.animate) {
          this.animate();
        }
      }
    },

    onRemove: function (map) {
      L.Marker.prototype.onRemove.call(this, map);

      if (this._circleLocation && map.hasLayer(this._circleLocation)) {
        map.removeLayer(this._circleLocation);
      }
    },

    setLatLng: function (latlng) {
      L.Marker.prototype.setLatLng.call(this, latlng);

      if (this._circleLocation) {
        this._circleLocation.setLatLng(latlng);
      }

      return this;
    },

    _initIcon: function () {
      if (this.options.icon) {
        L.Marker.prototype._initIcon.call(this);
      }
    },

    _removeIcon: function () {
      if (this.options.icon) {
        L.Marker.prototype._removeIcon.call(this);
      }
    },

    animate: function () {
      if (!this._circleLocation) {
        return this;
      }

      const circle = this._circleLocation;
      const originalRadius = this.options.circle.radius;
      let radius = circle.getRadius() * 2;
      let increment = 0;

      if (this._animationTimer) {
        window.clearInterval(this._animationTimer);
      }

      this._animationTimer = window.setInterval(function () {
        increment += 0.5;
        radius -= increment;

        if (radius <= originalRadius) {
          window.clearInterval(this._animationTimer);
          this._animationTimer = null;
          circle.setRadius(originalRadius);
          return;
        }

        circle.setRadius(radius);
      }, 200);

      return this;
    }
  });

  SearchControl.Marker = SearchMarker;

  // Permite activar el control desde las opciones iniciales del mapa.
  L.Map.addInitHook(function () {
    if (this.options.searchControl) {
      this.searchControl = L.control.search(this.options.searchControl);
      this.addControl(this.searchControl);
    }
  });

  // Forma recomendada de crear el control.
  L.control.search = function (options) {
    return new SearchControl(options);
  };

  return SearchControl;
});
