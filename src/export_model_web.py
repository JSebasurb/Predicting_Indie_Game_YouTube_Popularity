"""Exporta un pipeline de scikit-learn (preprocesamiento + regresión logística) a un JSON
que la demo web (docs/model.js) usa para predecir directamente en el navegador, sin servidor.

Soporta los pipelines P1, P2 y P3 del proyecto: imputación + log1p + estandarización,
one-hot de categóricas, TF-IDF del título y (opcional) selección de características.
"""
import json
from datetime import date

import numpy as np
import sklearn
from sklearn.linear_model import LogisticRegression

TOKEN_PATTERN = r"(?u)\b\w\w+\b"  # patrón por defecto de TfidfVectorizer (el JS lo replica)


def _floats(values):
    return [float(v) for v in np.asarray(values).ravel()]


def _numeric_block(transformer, columns, log):
    """Parámetros de imputación (mediana), log1p opcional y estandarización."""
    imputer = transformer.named_steps["imputar"]
    scaler = transformer.named_steps["escalar"]
    return {"columns": list(columns), "log": bool(log),
            "median": _floats(imputer.statistics_),
            "mean": _floats(scaler.mean_), "scale": _floats(scaler.scale_)}


def _categorical_block(encoder, columns):
    """Posición de cada categoría en el vector one-hot (y de la categoría 'infrecuente')."""
    names = list(encoder.get_feature_names_out(columns))
    values = {c: {} for c in columns}
    infrequent = {c: None for c in columns}
    for idx, name in enumerate(names):
        col = max((c for c in columns if name.startswith(c + "_")), key=len)
        value = name[len(col) + 1:]
        if value == "infrequent_sklearn":
            infrequent[col] = idx
        else:
            values[col][value] = idx
    return {"columns": list(columns), "size": len(names), "values": values, "infrequent": infrequent}


def _text_block(vectorizer, column):
    """Vocabulario e IDF del TF-IDF (se verifica que la configuración sea la que replica el JS)."""
    ok = (vectorizer.token_pattern == TOKEN_PATTERN and vectorizer.norm == "l2" and vectorizer.lowercase
          and not vectorizer.strip_accents and not vectorizer.stop_words and vectorizer.use_idf
          and not vectorizer.binary and vectorizer.analyzer == "word")
    if not ok:
        raise ValueError("La configuración del TfidfVectorizer no es compatible con la demo web.")
    return {"column": column, "ngram_range": list(vectorizer.ngram_range),
            "sublinear_tf": bool(vectorizer.sublinear_tf),
            "vocab": {term: int(i) for term, i in vectorizer.vocabulary_.items()},
            "idf": _floats(vectorizer.idf_)}


def pipeline_to_dict(pipe, class_names, meta=None):
    """Convierte el pipeline entrenado en un diccionario serializable a JSON."""
    prep = pipe.named_steps["prep"]
    clf = pipe.named_steps["clf"]
    if not isinstance(clf, LogisticRegression):
        raise TypeError("La demo web solo soporta regresión logística (el modelo es "
                        f"{type(clf).__name__}). Entrena un pipeline con LogisticRegression.")
    if list(clf.classes_) != list(range(len(class_names))) or len(class_names) != 3:
        raise ValueError("Se esperan 3 clases codificadas como 0, 1 y 2.")
    select = pipe.named_steps.get("select")

    model = {"offsets": {}}
    groups, offset = [], 0
    for name, transformer, columns in prep.transformers_:
        if name == "remainder":
            continue
        cols = [columns] if isinstance(columns, str) else list(columns)
        if name in ("num_log", "num_lin"):
            block, size = _numeric_block(transformer, cols, name == "num_log"), len(cols)
            groups += cols
        elif name == "cat":
            block = _categorical_block(transformer, cols)
            size = block["size"]
            names = list(transformer.get_feature_names_out(cols))
            groups += [max((c for c in cols if n.startswith(c + "_")), key=len) for n in names]
        elif name == "texto":
            block = _text_block(transformer, cols[0])
            size = len(block["vocab"])
            groups += [cols[0]] * size
        else:
            raise ValueError(f"Bloque de preprocesamiento no soportado: {name}")
        key = "text" if name == "texto" else name  # el JS usa la clave 'text'
        model[key] = block
        model["offsets"][key] = offset
        offset += size

    model["n_features_full"] = offset
    model["groups"] = groups
    model["select"] = [int(i) for i in select.get_support(indices=True)] if select is not None else None
    model["coef"] = clf.coef_.tolist()
    model["intercept"] = _floats(clf.intercept_)
    kind = "P3" if select is not None else ("P2" if "text" in model else "P1")
    model["meta"] = {"model": "Regresión logística multinomial", "preprocessing": kind,
                     "classes": list(class_names), "C": float(clf.C),
                     "sklearn_version": sklearn.__version__, "exported_on": date.today().isoformat(),
                     "is_demo": False, **(meta or {})}
    return model


def export_pipeline_to_json(pipe, path, class_names, meta=None):
    """Guarda el modelo en `path` (por ejemplo docs/model.json) y devuelve su tamaño en KB."""
    model = pipeline_to_dict(pipe, class_names, meta)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(model, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    size_kb = round(len(json.dumps(model, ensure_ascii=False)) / 1024, 1)
    print(f"Modelo exportado a {path} ({size_kb} KB, {model['n_features_full']} características)")
    return size_kb
