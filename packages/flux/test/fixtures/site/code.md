---
title: Code
layout: false
---

Rendered: {{ page.title }}

Inline: `{{ page.title }}` and `{% if x %}`.

```liquid
{{ page.title }}
{% for x in y %}{% endfor %}
```

~~~html
<p>{{ page.title }}</p>
~~~

- In a list:

  ```js
  const t = "{{ page.title }}";
  ```

> In a quote:
>
> ```
> {% raw %}{{ quoted }}
> ```

````md
```
{{ nested }}
```
````
