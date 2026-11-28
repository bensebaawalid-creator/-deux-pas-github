// leaflet.markercluster attend une variable globale L : on l'expose avant son import.
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";

(window as unknown as { L: typeof L }).L = L;

export { L };
