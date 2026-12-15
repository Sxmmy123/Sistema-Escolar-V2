/**
 * Referencias del SDK Admin para un único colegio. Este SDK no aplica las reglas
 * del cliente. La pertenencia de cada UID se comprueba por separado.
 */
export const validSchoolId = value =>
  typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,62}$/.test(value);

export const validDocumentId = value => typeof value === "string" &&
  value.length > 0 && value.length <= 256 && value !== "." && value !== ".." &&
  !/[\/\u0000-\u001f\u007f]/.test(value) && !/^__.*__$/.test(value);

export function createSchoolStore(root, colegioId) {
  if (!validSchoolId(colegioId)) throw new TypeError("El código de colegio no es válido.");
  const path = relative => {
    if (typeof relative !== "string" || !relative.split("/").every(validDocumentId)) {
      throw new TypeError("Ruta de datos no válida.");
    }
    return `colegios/${colegioId}/${relative}`;
  };
  const lookup = async (group, uid) => {
    if (!validDocumentId(uid)) throw new TypeError("Identificador de cuenta no válido.");
    return (await root.doc(`${group}/${uid}`).get()).data();
  };
  return Object.freeze({
    colegioId,
    doc: relative => root.doc(path(relative)),
    collection: relative => root.collection(path(relative)),
    getAll: (...refs) => root.getAll(...refs),
    batch: () => root.batch(),
    runTransaction: callback => root.runTransaction(callback),
    isSuperAdmin: async uid => (await lookup("plataforma", uid))?.activo === true,
    binding: async uid => (await lookup("vinculaciones", uid))?.colegioId
  });
}

/** El vínculo pertenece a la cuenta de Authentication y no al perfil editable del colegio. */
export async function ownsAccount(db, uid) {
  return validSchoolId(db.colegioId) && validDocumentId(uid) && (await db.binding(uid)) === db.colegioId;
}
