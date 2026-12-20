"""Retouche « style de la carte originale » appliquée au fond peint, avant l'habillage :
encre sépia, plaines lavande marbrées, forêt mauve-rosé, texture éponge et grain."""
import cv2, numpy as np

def _bruit(h, w, echelle, graine):
    r = np.random.default_rng(graine).random((max(2, h // echelle), max(2, w // echelle))).astype(np.float32)
    return cv2.resize(r, (w, h), interpolation=cv2.INTER_CUBIC)

def eponge(h, w, graine=1):
    n = 0.5 * _bruit(h, w, 3, graine) + 0.3 * _bruit(h, w, 7, graine + 1) + 0.2 * _bruit(h, w, 16, graine + 2)
    n = (n - n.min()) / (n.max() - n.min())
    return n

def styliser(bgr, force=1.0, graine=3):
    h, w = bgr.shape[:2]
    img = bgr.astype(np.float32)
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV).astype(np.float32)
    H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    L = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    violet = np.clip((S - 35) / 30, 0, 1) * ((H > 115) & (H < 170))
    violet = cv2.GaussianBlur(violet.astype(np.float32), (0, 0), 2)
    neutre = np.clip(1 - S / 70, 0, 1) * (1 - violet)
    # 0. relief : contraste local dans les zones neutres (faces enneigées blanches, versants fauves)
    moy = cv2.GaussianBlur(L, (0, 0), 7)
    Lc = np.clip(moy + (L - moy) * (1 + 1.4 * force), 0, 255)
    haut = np.clip((Lc - moy) / 25, 0, 1)            # faces éclairées -> plus blanches
    Lc = np.clip(Lc + haut * 25 * force, 0, 255)
    L = L * (1 - neutre) + Lc * neutre
    # 1. dégradé : encre sépia -> ombre fauve -> lavande pâle (zones peu saturées : montagnes, givre)
    t = np.clip(L / 255, 0, 1)
    sombre = np.array([32, 52, 84], np.float32)      # BGR brun encre
    fauve = np.array([118, 140, 172], np.float32)
    clair = np.array([232, 226, 232], np.float32)    # lavande-gris
    g1 = np.clip(t / .55, 0, 1)[..., None]; g2 = np.clip((t - .55) / .45, 0, 1)[..., None]
    carte = (sombre * (1 - g1) + fauve * g1) * (t[..., None] < .55) + (fauve * (1 - g2) + clair * g2) * (t[..., None] >= .55)
    carte = cv2.GaussianBlur(carte, (0, 0), .6)
    k = (neutre * .85 * force)[..., None]
    img = img * (1 - k) + carte * k
    # 1b. relief des montagnes : frange fauve sous chaque crête, éclat blanc au-dessus
    encre = np.clip((120 - L) / 50, 0, 1) * neutre
    encre = cv2.dilate(encre, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    encre = cv2.GaussianBlur(encre, (0, 0), .8)
    # trait d'encre noir -> brun sépia épais
    img = img * (1 - (encre * .9 * force)[..., None]) + np.array([38, 62, 98], np.float32) * (encre * .9 * force)[..., None]
    def dec(m, dx, dy): return cv2.warpAffine(m, np.float32([[1, 0, dx], [0, 1, dy]]), (w, h))
    frange = np.clip(sum(dec(encre, 1, d) for d in (2, 4, 6, 8)) / 2.2, 0, 1)
    frange = np.clip(cv2.GaussianBlur(frange, (0, 0), 1.6) - encre, 0, 1) * neutre
    eclat = np.clip(cv2.GaussianBlur(dec(encre, -1, -3) + dec(encre, -2, -6), (0, 0), 2.2) - encre - frange, 0, 1) * neutre
    img = img * (1 - (eclat * .75 * force)[..., None]) + np.array([245, 242, 246], np.float32) * (eclat * .75 * force)[..., None]
    img = img * (1 - (frange * .85 * force)[..., None]) + np.array([92, 118, 156], np.float32) * (frange * .85 * force)[..., None]
    # 2. forêt : plus claire et plus rosée, marbrée
    marbre = eponge(h, w, graine + 10)
    rose = img.copy(); rose[..., 2] *= 1.12; rose[..., 1] *= 0.97; rose = rose * 1.08 + 6
    rose *= (0.85 + 0.3 * marbre[..., None])
    kv = (violet * .7 * force)[..., None]
    img = img * (1 - kv) + rose * kv
    # 3. éponge et grain partout
    ep = eponge(h, w, graine)
    taches = np.clip((ep - .5) * 2.2, -1, 1)
    img *= (1 + 0.10 * force * taches[..., None])
    grain = np.random.default_rng(graine + 7).normal(0, 1, (h, w)).astype(np.float32)
    img += (7 * force) * cv2.GaussianBlur(grain, (0, 0), .7)[..., None]
    # 4. netteté
    flou = cv2.GaussianBlur(img, (0, 0), 1.6)
    img = cv2.addWeighted(img, 1.6, flou, -.6, 0)
    return np.clip(img, 0, 255).astype(np.uint8)

def grain_final(bgr, force=.6, graine=11):
    h, w = bgr.shape[:2]
    img = bgr.astype(np.float32)
    ep = eponge(h, w, graine)
    img *= (1 + 0.05 * force * np.clip((ep - .5) * 2.2, -1, 1)[..., None])
    g = np.random.default_rng(graine).normal(0, 1, (h, w)).astype(np.float32)
    img += 5 * force * cv2.GaussianBlur(g, (0, 0), .6)[..., None]
    return np.clip(img, 0, 255).astype(np.uint8)

if __name__ == '__main__':
    import sys
    cv2.imwrite(sys.argv[2], styliser(cv2.imread(sys.argv[1])))
