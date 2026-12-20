# Générateur de cartes Lorecraft

Produit une carte dessinée (parchemin, lavis, montagnes au pinceau, forêts en touches, rivières, routes, falaises, monuments, noms dorés) à partir d'une **fiche JSON**, dans le style de la carte de Crystalsong Forest.

Ce dossier n'est pas utilisé par le site : c'est un outil.

## Utilisation

```bash
pip install opencv-python-headless numpy pillow cairocffi
python3 carto.py fiches/crystalsong.json sortie.jpg
```

Le rendu prend environ 5 secondes. Le script écrit aussi `sortie-reperes.json` : la liste des lieux nommés avec leurs coordonnées normalisées (0 à 1), prête à devenir des repères dans l'onglet Carte.

## Peindre la carte avec l'IA (essai)

1. `python3 carto.py fiches/crystalsong.json exemples/crystalsong-plan-ia.jpg --mode plan_ia` : terrain aux montagnes esquissées légèrement, sans routes ni monuments (plus `…-hauteurs.png`, inutilisé pour l'instant).
2. Ouvrir [peindre_carte.ipynb dans Colab](https://colab.research.google.com/github/cayl93/lorecraft/blob/main/outils/cartes/peindre_carte.ipynb) (GPU T4 gratuit) : Stable Diffusion XL repeint le plan, ControlNet contours suit le plan pendant 55 % des étapes, la mer est interdite dans la consigne, IP-Adapter reprend le style des extraits `reference-montagnes.jpg`, `reference-foret.jpg` et `reference.jpg`, puis une seconde passe en 2048 px ajoute le détail.
3. `python3 carto.py fiches/crystalsong.json finale.jpg --mode habiller --fond carte_peinte.png` : pose monuments, noms, bannière et cadre sur l'image peinte.

## Langue des noms

`--langue bi` (défaut) : nom français + sous-titre anglais ; `--langue fr` : français seul ; `--langue en` : anglais seul.
Dans la fiche, chaque lieu ou texte peut avoir `nom_en` (ou `texte_en`) ; sinon le sous-titre est utilisé.

## La fiche

Toutes les coordonnées sont normalisées : `[x, y]` entre 0 et 1, origine en haut à gauche.

| Clé | Rôle |
|---|---|
| `taille`, `graine` | Taille en pixels (défaut 1800 × 1200) ; graine du hasard (même graine = même carte). |
| `reference`, `force_reference` | Image dont on reprend l'équilibre des couleurs, et dans quelle mesure (0 à 1). |
| `titre` | Bannière : `texte`, `sous`, `x`, `y`, `echelle`. |
| `zones` | Lavis de terrain : `forme` (polygone), `couleur`, `opacite`, `deforme` (bords irréguliers, px), `flou`, `coeur` (couleur foncée au centre), `reflet`, `eponge` (taches), `feuillage` (forêt en touches : `taille`, `densite`, `opacite`, `reflets`, `ombres`, `flou`), `sans_relief` (aucune montagne dedans). |
| `rivieres` | `trace`, `largeur` [source, embouchure], `meandres` (px), `lissage`, `couleur`, `lac` {`x`, `y`, `rx`, `ry`}. |
| `routes` | `trace`, `style` (`plein` ou `pointille`). |
| `falaises` | `trace`, `sens` (1 ou -1 : côté des hachures). |
| `relief` | `chaines` (`trace`, `largeur`, `taille`, `densite`) ; `remplir` (`formes`, `taille`, `densite`, `pas`) sème du relief dans les vides ; `limite_bas`. |
| `lieux` | `sprite` (nom d'un fichier de `sprites/`, facultatif), `x`, `y`, `taille` (hauteur en px), `nom`, `sous`, `taille_nom`, `etiquette` (`dessous` ou `dessus`), `decalage`, `retourne`, `lueur` (halo qui épouse la silhouette, couleur RVB), `eclat` (éclaircit le symbole), `repere` (false pour l'exclure de la liste des repères), `article` (id d'article du wiki). |
| `textes` | Grands noms de régions : `texte`, `sous`, `x`, `y`, `taille`, `police`, `style` (`grave`, `or`, `encre`). |

Les montagnes ont cinq formes tirées au hasard : pic, pics jumeaux, plateau à falaises, aiguille, colline (voir `FORMES` dans `montagnes.py`).

## Ordre de rendu

papier → zones (lavis, éponge, feuillage) → rivières → routes → falaises → relief → bords brûlés → monuments → noms → cadre et bannière → grain, couleurs de la référence, vignette.

## Contenu

- `carto.py` : le générateur ; `montagnes.py` : dessin des montagnes et coups de pinceau.
- `sprites/` : monuments découpés sur les cartes de Crystalsong (arbres de cristal, Grand Arbre, ruines, grotte, belvédère, cristaux, pont, rose des vents, temple, autels, campement, porte, tour) ; les fichiers qui commencent par `_` servent au cadre.
- `polices/` : Cinzel, Cinzel Decorative, IM Fell English SC (Google Fonts, licence SIL Open Font License).
- `fiches/crystalsong.json` : fiche de la Forêt du Chant de cristal ; `exemples/` : son rendu et ses repères.
