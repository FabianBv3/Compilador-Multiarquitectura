int sumar_arreglo(const int *v, int n) {
    int total = 0;
    for (int i = 0; i < n; ++i) total += v[i];
    return total;
}
int main(void) {
    int datos[4] = {2, 4, 6, 8};
    return sumar_arreglo(datos, 4);
}
