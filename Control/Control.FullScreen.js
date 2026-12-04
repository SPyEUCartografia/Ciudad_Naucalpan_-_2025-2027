/* =========================================================
   CONTROL DE PANTALLA COMPLETA
   Proyecto: Plantilla

   Funciones:
   - Activar y salir de pantalla completa.
   - Utilizar la API nativa del navegador cuando esté disponible.
   - Ofrecer una alternativa simulada (pseudo-fullscreen).
   - Integrarse con el control de zoom de Leaflet.
   - Emitir los eventos enterFullscreen y exitFullscreen.
   ========================================================= */

(function (factory) {
	if (typeof define === 'function' && define.amd) {
		define(['leaflet'], factory);
	} else if (typeof module === 'object' && module.exports) {
		module.exports = factory(require('leaflet'));
	} else {
		factory(window.L);
	}
}(function (L) {
	'use strict';

	if (!L) {
		throw new Error(
			'Control.FullScreen requiere que Leaflet se cargue antes.'
		);
	}

	// -----------------------------------------------------
	// DETECCIÓN DE LA API NATIVA DE PANTALLA COMPLETA
	// -----------------------------------------------------

	function getFullscreenAPI() {
		var variants = [
			{
				request: 'requestFullscreen',
				exit: 'exitFullscreen',
				element: 'fullscreenElement',
				enabled: 'fullscreenEnabled',
				change: 'fullscreenchange',
				error: 'fullscreenerror'
			},
			{
				request: 'webkitRequestFullscreen',
				exit: 'webkitExitFullscreen',
				element: 'webkitFullscreenElement',
				enabled: 'webkitFullscreenEnabled',
				change: 'webkitfullscreenchange',
				error: 'webkitfullscreenerror'
			}
		];

		for (var i = 0; i < variants.length; i++) {
			var api = variants[i];

			if (
				document.documentElement &&
				typeof document.documentElement[api.request] === 'function' &&
				typeof document[api.exit] === 'function'
			) {
				return api;
			}
		}

		return null;
	}

	var fullscreenAPI = getFullscreenAPI();

	function isNativeFullscreen(element) {
		return Boolean(
			fullscreenAPI &&
			document[fullscreenAPI.element] === element
		);
	}

	// -----------------------------------------------------
	// CONTROL LEAFLET
	// -----------------------------------------------------

	L.Control.FullScreen = L.Control.extend({

		options: {
			position: 'topleft',

			title: 'Activar pantalla completa',
			titleCancel: 'Apagar Pantalla completa',

			forceSeparateButton: false,
			forcePseudoFullscreen: false,

			fullscreenElement: null,
			content: null
		},

		// -------------------------------------------------
		// CREAR EL CONTROL
		// -------------------------------------------------

		onAdd: function (map) {
			this._map = map;

			var className = 'leaflet-control-zoom-fullscreen';
			var container;

			// Si existe el control de zoom, se integra con él.
			if (map.zoomControl && !this.options.forceSeparateButton) {
				container = map.zoomControl._container;
			} else {
				container = L.DomUtil.create('div', 'leaflet-bar');
			}

			if (this.options.content) {
				className += ' fullscreen-custom-content';
			} else {
				className += ' fullscreen-icon';
			}

			this._container = container;

			this._createButton(
				this.options.title,
				className,
				this.options.content || '',
				container
			);

			this._map.fullscreenControl = this;

			this._map.on(
				'enterFullscreen exitFullscreen',
				this._updateButtonState,
				this
			);

			// Detectar también cambios de pantalla completa
			// realizados mediante el teclado o el navegador.
			if (fullscreenAPI) {
				// Conservar la referencia vinculada para que "this"
				// apunte al control Leaflet y pueda retirarse en onRemove.
				this._boundFullscreenChange =
					this._handleFullscreenChange.bind(this);

				document.addEventListener(
					fullscreenAPI.change,
					this._boundFullscreenChange,
					false
				);
			}

			this._updateButtonState();

			return container;
		},

		// -------------------------------------------------
		// ELIMINAR EL CONTROL Y SUS EVENTOS
		// -------------------------------------------------

		onRemove: function (map) {
			if (this._button) {
				L.DomEvent.off(this._button, 'click', L.DomEvent.stop);
				L.DomEvent.off(
					this._button,
					'click',
					this.toggleFullScreen,
					this
				);
			}

			map.off(
				'enterFullscreen exitFullscreen',
				this._updateButtonState,
				this
			);

			if (fullscreenAPI && this._boundFullscreenChange) {
				document.removeEventListener(
					fullscreenAPI.change,
					this._boundFullscreenChange,
					false
				);
				this._boundFullscreenChange = null;
			}

			if (map.fullscreenControl === this) {
				map.fullscreenControl = null;
			}

			this._map = null;
		},

		// -------------------------------------------------
		// CREAR BOTÓN
		// -------------------------------------------------

		_createButton: function (title, className, content, container) {
			var button = L.DomUtil.create('a', className, container);

			button.href = '#';
			button.title = title;
			button.setAttribute('role', 'button');
			button.setAttribute('aria-label', title);
			button.setAttribute('aria-pressed', 'false');

			if (content) {
				button.innerHTML = content;
			}

			L.DomEvent.disableClickPropagation(container);

			L.DomEvent
				.on(button, 'click', L.DomEvent.stop)
				.on(button, 'click', this.toggleFullScreen, this);

			this._button = button;

			return button;
		},

		// -------------------------------------------------
		// ACTIVAR / DESACTIVAR PANTALLA COMPLETA
		// -------------------------------------------------

		toggleFullScreen: function () {
			if (!this._map) {
				return;
			}

			if (this._map._isFullscreen) {
				this._exitFullscreen();
			} else {
				this._enterFullscreen();
			}
		},

		_enterFullscreen: function () {
			var map = this._map;
			var element = this.options.fullscreenElement || map.getContainer();

			if (
				fullscreenAPI &&
				!this.options.forcePseudoFullscreen
			) {
				var request = element[fullscreenAPI.request];

				if (typeof request === 'function') {
					try {
						var result = request.call(element);

						if (result && typeof result.then === 'function') {
							result.then(function () {
								this._handleFullscreenChange();
						}.bind(this)).catch(function () {
							this._enterPseudoFullscreen(element);
						}.bind(this));
						}

						return;
					} catch (error) {
						// Si falla la API nativa, se utiliza la alternativa.
					}
				}
			}

			this._enterPseudoFullscreen(element);
		},

		_exitFullscreen: function () {
			var map = this._map;
			var element = this.options.fullscreenElement || map.getContainer();

			if (
				fullscreenAPI &&
				!this.options.forcePseudoFullscreen &&
				isNativeFullscreen(element)
			) {
				try {
					var result = document[fullscreenAPI.exit]();

					// Sincronizar el estado cuando el navegador confirma
					// la salida. El evento fullscreenchange también lo actualiza.
					if (result && typeof result.then === 'function') {
						result.then(function () {
							this._handleFullscreenChange();
						}.bind(this)).catch(function () {
							this._exitPseudoFullscreen(element);
						}.bind(this));
					}

					return;
				} catch (error) {
					// Si falla la API nativa, se utiliza la alternativa.
				}
			}

			this._exitPseudoFullscreen(element);
		},

		// -------------------------------------------------
		// PANTALLA COMPLETA SIMULADA
		// -------------------------------------------------

		_enterPseudoFullscreen: function (element) {
			L.DomUtil.addClass(element, 'leaflet-pseudo-fullscreen');

			this._setFullscreenState(true);
		},

		_exitPseudoFullscreen: function (element) {
			L.DomUtil.removeClass(element, 'leaflet-pseudo-fullscreen');

			this._setFullscreenState(false);
		},

		// -------------------------------------------------
		// ACTUALIZAR ESTADO DEL MAPA
		// -------------------------------------------------

		_setFullscreenState: function (isFullscreen) {
			if (!this._map) {
				return;
			}

			var map = this._map;

			if (map._isFullscreen === isFullscreen) {
				return;
			}

			map._isFullscreen = isFullscreen;

			map.invalidateSize();

			map.fire(
				isFullscreen ? 'enterFullscreen' : 'exitFullscreen'
			);

			this._updateButtonState();
		},

		// -------------------------------------------------
		// RESPONDER A CAMBIOS NATIVOS DEL NAVEGADOR
		// -------------------------------------------------

		_handleFullscreenChange: function () {
			if (!this._map || !fullscreenAPI) {
				return;
			}

			var element = this.options.fullscreenElement ||
				this._map.getContainer();

			var isFullscreen =
				document[fullscreenAPI.element] === element;

			// Evitar que quede activa la clase de pantalla completa simulada
			// después de salir del modo nativo.
			if (!isFullscreen) {
				L.DomUtil.removeClass(element, 'leaflet-pseudo-fullscreen');
			}

			this._setFullscreenState(isFullscreen);
		},

		// -------------------------------------------------
		// ACTUALIZAR EL BOTÓN
		// -------------------------------------------------

		_updateButtonState: function () {
			if (!this._button || !this._map) {
				return;
			}

			var isFullscreen = Boolean(this._map._isFullscreen);

			this._button.title = isFullscreen
				? this.options.titleCancel
				: this.options.title;

			this._button.setAttribute(
				'aria-label',
				this._button.title
			);

			this._button.setAttribute(
				'aria-pressed',
				String(isFullscreen)
			);

			if (isFullscreen) {
				L.DomUtil.addClass(
					this._button,
					'leaflet-fullscreen-on'
				);
			} else {
				L.DomUtil.removeClass(
					this._button,
					'leaflet-fullscreen-on'
				);
			}
		}
	});

	// -----------------------------------------------------
	// MÉTODO DIRECTO DESDE EL MAPA
	// -----------------------------------------------------

	L.Map.include({

		toggleFullscreen: function () {
			if (this.fullscreenControl) {
				this.fullscreenControl.toggleFullScreen();
			}
		}
	});

	// -----------------------------------------------------
	// ACTIVACIÓN AUTOMÁTICA MEDIANTE OPCIONES DEL MAPA
	// -----------------------------------------------------

	L.Map.mergeOptions({
		fullscreenControl: false
	});

	L.Map.addInitHook(function () {
		if (this.options.fullscreenControl) {
			this.addControl(
				L.control.fullscreen(
					this.options.fullscreenControlOptions || {}
				)
			);
		}
	});

	// -----------------------------------------------------
	// FUNCIÓN PARA CREAR EL CONTROL
	// -----------------------------------------------------

	L.control.fullscreen = function (options) {
		return new L.Control.FullScreen(options);
	};

	return L.Control.FullScreen;
}));
