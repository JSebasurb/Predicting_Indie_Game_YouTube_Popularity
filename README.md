# Predicción de la popularidad de videos de desarrollo de juegos indie en YouTube

Proyecto de Machine Learning. Se construyó un dataset propio con la **YouTube Data API v3** y se comparan tres
preprocesamientos y tres modelos (regresión logística, random forest y XGBoost) para clasificar un video en tres
niveles de popularidad (baja, media, alta) usando solo información conocida **al publicar**.

**Demo interactiva:** `https://<usuario>.github.io/<repositorio>/` (reemplaza con tu usuario y el nombre del repositorio)

> **Pregunta de investigación:** ¿qué pesa más en la popularidad de un video, el contenido o el tamaño del canal?
> **Respuesta del estudio:** el canal pesa más, pero el contenido (sobre todo el título) aporta señal propia por encima del azar.

## Resultados

Evaluación en 762 videos de canales no vistos durante el entrenamiento (dataset limpio de 3,947 videos; 3,185 para entrenar).

| Modelo (preprocesamiento P2) | Exactitud | F1 macro | AUC | Entrenamiento (s) |
|---|---|---|---|---|
| **Regresión logística** | 0.560 | 0.559 | 0.741 | 0.38 |
| Random forest | 0.525 | 0.521 | 0.727 | 10.2 |
| XGBoost | 0.518 | 0.520 | 0.736 | 15.4 |
| Azar (línea base) | 0.335 | 0.335 | 0.501 | – |

| Ablación | F1 macro (CV) | F1 macro (prueba) |
|---|---|---|
| Solo contenido | 0.454 | 0.426 |
| Solo canal | 0.517 | 0.549 |
| Canal + contenido | 0.550 | 0.559 |

Las diferencias entre modelos están dentro del ruido de la validación cruzada (desviación de 0.02 a 0.04); lo que sí
se observa es que el modelo simple rinde igual que los complejos a una fracción del costo.

## Estructura del repositorio

```
├── README.md
├── requirements.txt
├── notebooks/
│   ├── 01_recoleccion_youtube.ipynb          # recolecta el dataset con la API (varios días por la cuota)
│   └── 02_proyecto_completo_modelos.ipynb    # limpieza, EDA, 3 preprocesamientos, 3 modelos, complejidad, demo y exportación
├── src/
│   └── export_model_web.py                   # convierte el modelo entrenado en docs/model.json
├── docs/                                     # sitio de GitHub Pages (la demo)
│   ├── index.html · style.css · app.js       # interfaz
│   ├── model.js                              # motor de inferencia en JavaScript (sin librerías)
│   ├── model.json                            # modelo exportado (ver aviso más abajo)
│   └── img/                                  # figuras del análisis
└── results/                                  # tablas generadas (limpieza, complejidad empírica)
```

## Cómo reproducir el experimento

1. Crea una API key de *YouTube Data API v3* en Google Cloud (no hace falta activar facturación) y guárdala como
   secreto `YT_API_KEY` en Google Colab. **No la subas a GitHub.**
2. Ejecuta `notebooks/01_recoleccion_youtube.ipynb` (repite cada día hasta tener el tamaño deseado; la cuota gratuita
   es limitada). Genera `dataset_youtube_indie_raw.csv` en tu Drive.
3. Ejecuta `notebooks/02_proyecto_completo_modelos.ipynb` con `USE_DEMO_DATA = False`. Genera las figuras, las tablas
   y `model.json`.

Semilla aleatoria fija (42); las versiones de las librerías quedan registradas en `resultados/versiones.csv`.
El dataset no se redistribuye (términos de la API de YouTube): el notebook 1 permite regenerarlo.

## Demo web con GitHub Pages

La demo corre **completamente en el navegador**: `docs/model.js` replica el preprocesamiento (log, estandarización,
one-hot, TF-IDF) y la regresión logística a partir de `docs/model.json`. No usa servidor ni envía datos a ningún lado.
Además de la probabilidad de cada clase, muestra qué factores empujan la predicción hacia popularidad alta o baja.

### Aviso importante: reemplaza el modelo de demostración

El `docs/model.json` que trae este repositorio es un **modelo de demostración entrenado con datos sintéticos** (la
página lo avisa con un banner amarillo). Para que la demo use tu modelo real:

1. En el notebook 2, ejecuta la sección **11b** (exporta el modelo y, en Colab, descarga `model.json`).
2. Copia ese archivo a `docs/model.json` (sobrescribe el existente).
3. Copia a `docs/img/` las figuras de la carpeta `figuras/` de tu Drive (los nombres que espera la página están en `docs/index.html`).
4. Haz commit y push. El banner de demostración desaparece solo cuando el modelo se exporta con datos reales.

### Publicar en GitHub Pages

1. Crea un repositorio **público** en GitHub y sube el contenido de esta carpeta:
   ```bash
   git init
   git add .
   git commit -m "Proyecto ML: popularidad de videos indie en YouTube"
   git branch -M main
   git remote add origin https://github.com/<usuario>/<repositorio>.git
   git push -u origin main
   ```
2. En el repositorio: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, elige la rama
   `main` y la carpeta **/docs**, y guarda.
3. Espera uno o dos minutos. La demo queda en `https://<usuario>.github.io/<repositorio>/`.

### Probar la demo en tu computador

```bash
cd docs
python -m http.server 8000
```
y abre http://localhost:8000. (Abrir `index.html` con doble clic no funciona porque el navegador bloquea la lectura de `model.json`.)

## Limitaciones

- Los suscriptores se midieron al recolectar los datos, no al publicar cada video, y pueden reflejar el éxito pasado del canal.
- Los videos se obtuvieron por búsqueda de palabras clave (posible sesgo de selección) y el estudio cubre un solo nicho.
- La evaluación usa una sola partición por canal de 762 videos: diferencias menores a 0.03 en F1 macro no son concluyentes.
- La demo es una estimación estadística con fines educativos; no garantiza la popularidad de ningún video.

## Datos y términos de uso

Solo se usaron metadatos públicos de videos y canales, sin datos personales de espectadores, y exclusivamente para este
proyecto académico, respetando los términos de servicio de la API de YouTube.

## Uso de herramientas de IA

[Declara aquí cómo usaste herramientas de IA en el proyecto, según lo acordado con tu profesor.]

## Autor

Juan Sebastián Sánchez Urbano · [afiliación] · Curso de Machine Learning

## Licencia

[Elige una licencia (por ejemplo MIT) o indica que es un trabajo académico sin licencia abierta.]
