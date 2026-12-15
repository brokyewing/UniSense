import 'package:flutter/material.dart';

/// Web'in koyu teması (frontend/tailwind.config.js): slate-950 zemin,
/// accent (violet) ve amber vurgu. Açık tema F3'e kalır.
class AppColors {
  const AppColors._();

  static const slate950 = Color(0xFF020617);
  static const slate900 = Color(0xFF0F172A);
  static const slate800 = Color(0xFF1E293B);
  static const slate400 = Color(0xFF94A3B8);
  static const slate100 = Color(0xFFF1F5F9);
  static const accent400 = Color(0xFFA78BFA);
  static const accent600 = Color(0xFF7C3AED);
  static const amber400 = Color(0xFFFBBF24);
}

ThemeData buildDarkTheme() {
  final scheme =
      ColorScheme.fromSeed(
        seedColor: AppColors.accent600,
        brightness: Brightness.dark,
      ).copyWith(
        surface: AppColors.slate950,
        onSurface: AppColors.slate100,
        primary: AppColors.accent400,
        onPrimary: AppColors.slate950,
        secondary: AppColors.amber400,
        onSecondary: AppColors.slate950,
        surfaceContainer: AppColors.slate900,
        surfaceContainerHigh: AppColors.slate800,
        onSurfaceVariant: AppColors.slate400,
      );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: AppColors.slate950,
    // Inter benzeri sistem fontu: pakete font gömülmez.
    fontFamilyFallback: const ['Inter', 'Roboto', 'sans-serif'],
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.slate950,
      foregroundColor: AppColors.slate100,
      elevation: 0,
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: AppColors.slate900,
      indicatorColor: AppColors.accent600.withValues(alpha: 0.35),
      labelTextStyle: const WidgetStatePropertyAll(
        TextStyle(fontSize: 12, color: AppColors.slate100),
      ),
    ),
  );
}
