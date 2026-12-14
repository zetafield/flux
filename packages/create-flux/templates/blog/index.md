---
title: Home
---

# {{ data.site.name }}

{{ data.site.description }}

## Recent Posts

<ul class="post-list">
{% for post in collections.blog limit: 5 %}
  <li><a href="{{ post.url }}">{{ post.title }}</a> - <time datetime="{{ post.date | date: '%Y-%m-%d' }}">{{ post.date | date: '%B %d, %Y' }}</time></li>
{% endfor %}
</ul>
