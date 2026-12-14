int main(void) {
    unsigned int n = 27;
    int pasos = 0;
    while (n > 1) {
        if (n % 2 == 0) n /= 2;
        else n = 3 * n + 1;
        pasos++;
    }
    return pasos;
}
