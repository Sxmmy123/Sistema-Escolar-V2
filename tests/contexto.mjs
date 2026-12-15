import {seleccionarColegio} from "../src/escuela/contexto.js";
seleccionarColegio({id:"test", nombre:"Colegio de pruebas", multigrado:true});

import { ADMIN_USER } from "../src/firebase/config.js";
ADMIN_USER.uid="gestor-de-pruebas";
