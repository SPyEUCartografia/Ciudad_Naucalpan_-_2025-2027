
/* =========================================================
   CONTROL DE COORDENADAS Y PROYECCIÓN
   Proyecto: Plantilla

   Funciones:
   - Mostrar coordenadas geográficas.
   - Mostrar coordenadas proyectadas.
   - Cambiar el sistema de referencia (CRS).
   - Configurar precisión decimal y formato.
   ========================================================= */

L.Control.coordProjection = L.Control.extend({

    // -----------------------------------------------------
    // CONFIGURACIÓN DEL CONTROL
    // -----------------------------------------------------

    options: {
        position: 'bottomleft',

        separator: ' | ',
        emptyString: 'Esperando coordenadas...',

        lngFirst: false,
        numDigits: 6,

        lngFormatter: null,
        latFormatter: null,

        prefix: '',

        crs: 'EPSG4326',
        crsProjObject: null
    },

    // -----------------------------------------------------
    // INICIALIZACIÓN DEL CONTROL
    // -----------------------------------------------------

    onAdd: function (map) {

        this._map = map;

        this._container = L.DomUtil.create(
            'div',
            'leaflet-control-coord-projection'
        );

        L.DomEvent.disableClickPropagation(this._container);
        L.DomEvent.disableScrollPropagation(this._container);

        this._container.textContent = this.options.emptyString;

        map.on('mousemove', this._onMouseMove, this);

        return this._container;
    },

    // -----------------------------------------------------
    // ELIMINACIÓN DEL CONTROL
    // -----------------------------------------------------

    onRemove: function (map) {

        map.off('mousemove', this._onMouseMove, this);

        this._map = null;
        this._container = null;
        this._lastLatLng = null;
    },

    // -----------------------------------------------------
    // ACTUALIZACIÓN DE COORDENADAS
    // -----------------------------------------------------

    _onMouseMove: function (event) {

        if (!event.latlng || !this._container) {
            return;
        }

        this._lastLatLng = event.latlng;

        const coordinates = this._projectTo(
            this.options.crs,
            event.latlng,
            this.options.crsProjObject
        );

        if (!coordinates) {
            return;
        }

        const isGeographic = coordinates.type === 'geographic';

        const firstValue = isGeographic
            ? this._formatValue(
                coordinates.lat,
                this.options.latFormatter,
                this.options.numDigits
            )
            : this._formatValue(
                coordinates.x,
                null,
                this.options.numDigits
            );

        const secondValue = isGeographic
            ? this._formatValue(
                coordinates.lng,
                this.options.lngFormatter,
                this.options.numDigits
            )
            : this._formatValue(
                coordinates.y,
                null,
                this.options.numDigits
            );

        const value = this.options.lngFirst
            ? secondValue + this.options.separator + firstValue
            : firstValue + this.options.separator + secondValue;

        this._container.textContent = this.options.prefix
            ? this.options.prefix + ' ' + value
            : value;
    },

    // -----------------------------------------------------
    // FORMATEO DE COORDENADAS
    // -----------------------------------------------------

    _formatValue: function (value, formatter, digits) {

        if (typeof formatter === 'function') {
            return formatter(value);
        }

        return L.Util.formatNum(value, digits);
    },

    // -----------------------------------------------------
    // TRANSFORMACIÓN DE COORDENADAS
    // -----------------------------------------------------

    _projectTo: function (crs, latLng, crsProjObject) {

        let projection = crsProjObject || crs;

        // CRS personalizado mediante Proj4Leaflet
        if (projection && typeof projection.project === 'function') {

            const point = projection.project(latLng);

            return {
                type: 'projected',
                x: point.x,
                y: point.y
            };
        }

        // Sistemas de referencia integrados en Leaflet
        switch (crs) {

            case 'EPSG3395': {

                const point = L.Projection.Mercator.project(latLng);

                return {
                    type: 'projected',
                    x: point.x,
                    y: point.y
                };
            }

            case 'EPSG3857': {

                const point = L.Projection.SphericalMercator.project(latLng);

                return {
                    type: 'projected',
                    x: point.x,
                    y: point.y
                };
            }

            case 'EPSG4326':
            default:

                return {
                    type: 'geographic',
                    lat: latLng.lat,
                    lng: latLng.lng
                };
        }
    },

    // -----------------------------------------------------
    // CAMBIO DEL SISTEMA DE REFERENCIA
    // -----------------------------------------------------

    changeCrs: function (crs, crsProjObject) {

        this.options.crs = crs;

        if (crsProjObject !== undefined) {
            this.options.crsProjObject = crsProjObject;
        }

        // Actualizar las coordenadas sin esperar
        // al siguiente movimiento del cursor.

        if (this._lastLatLng) {

            this._onMouseMove({
                latlng: this._lastLatLng
            });
        }

        return this;
    }

});


// =========================================================
// CONFIGURACIÓN PREDETERMINADA DEL MAPA
// =========================================================

L.Map.mergeOptions({
    positionControl: false
});


// =========================================================
// INICIALIZACIÓN AUTOMÁTICA DEL CONTROL
// =========================================================

L.Map.addInitHook(function () {

    if (this.options.positionControl) {

        this.positionControl = L.control.coordProjection(
            this.options.positionControlOptions || {}
        );

        this.addControl(this.positionControl);
    }
});


// =========================================================
// FUNCIÓN DE ACCESO AL CONTROL
// =========================================================

L.control.coordProjection = function (options) {

    return new L.Control.coordProjection(options);
};
