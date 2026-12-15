from django.contrib import admin

from .models import Breed, Species


@admin.register(Species)
class SpeciesAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "is_active")


@admin.register(Breed)
class BreedAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "species", "farm", "is_active")
    list_filter = ("species", "is_active")
