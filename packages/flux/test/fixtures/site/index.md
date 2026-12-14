---
title: Home
---

# Welcome to {{ data.site.name }}

{%- for post in collections.blog %}
- [{{ post.title }}]({{ post.url }}) ({{ post.date | date: '%Y-%m-%d' }})
{%- endfor %}
