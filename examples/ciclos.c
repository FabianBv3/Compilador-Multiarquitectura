int main(void) {
    int suma = 0;
    for (int i = 1; i <= 10; i++) suma += i;
    int j = 3;
    while (j > 0) { suma -= j; j--; }
    return suma;
}
